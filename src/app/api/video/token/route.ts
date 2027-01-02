import { adminDb } from "@/lib/firebase/admin";
import { NextResponse } from "next/server";
import { BUNNY_CONFIG } from "@/lib/bunny/config";
import { getServerAuth } from "@/lib/server-auth";
import { hasDepartment, resolveTeacher } from "@/lib/teacher-auth";
import crypto from "crypto";
import { BUNNY_GUID_RE, canReviewCourseContent, extractStoragePath, isCourseScopedPath } from "@/lib/media-security";
import { logServerActivity } from "@/lib/server-activity-logger";
import { studentOnVpn, VPN_ON } from "@/lib/vpn";
import { EXAM_RUNNING, runningExam } from "@/lib/exam-attempts";

// استخراج YouTube Video ID من أي صيغة رابط (بما في ذلك Shorts)
function extractYouTubeId(url: string): string | null {
    const regExp = /^.*(youtu\.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=|shorts\/)([^#&?]{11}).*/;
    const match = url.match(regExp);
    return match && match[2].length === 11 ? match[2] : null;
}

function obfuscate(id: string): string {
    return Buffer.from(id).toString("base64");
}

export async function GET(request: Request) {
    const user = await getServerAuth(request);
    if (!user || user.status === "blocked" || user.status === "suspended") {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const courseId = searchParams.get("courseId");
    const lessonId = searchParams.get("lessonId");

    if (!courseId || !lessonId) {
        return NextResponse.json({ error: "Missing params" }, { status: 400 });
    }

    const safeId = /^[\w-]+$/;
    if (!safeId.test(courseId) || !safeId.test(lessonId)) {
        return NextResponse.json({ error: "Invalid params" }, { status: 400 });
    }

    if (studentOnVpn(request, user)) return NextResponse.json(VPN_ON, { status: 403 });
    // lessons stay closed while this student is sitting an exam, whatever tab or device asks
    if (await runningExam(user)) return NextResponse.json(EXAM_RUNNING, { status: 423 });

    // 1. التحقق من التسجيل ونشاط الحساب (تخطي للمسؤول والمدرس صاحب الكورس ومراجع المحتوى - مشاهدة فقط)
    if (user.role !== "admin" && !canReviewCourseContent(user)) {
        const courseRef = adminDb.doc(`courses/${courseId}`);
        const courseSnap = await courseRef.get();
        if (!courseSnap.exists) {
            return NextResponse.json({ error: "Course not found" }, { status: 404 });
        }
        const team = user.role === "teacher_assistant" ? await resolveTeacher(user) : null;
        const isInstructor = courseSnap.data()?.instructor_id === (team && hasDepartment(team, "content") ? team.uid : user.uid);

        if (!isInstructor) {
            const enrollmentRef = adminDb.doc(`enrollments/${user.uid}_${courseId}`);
            const enrollmentSnap = await enrollmentRef.get();

            if (!enrollmentSnap.exists) {
                return NextResponse.json({ error: "Not enrolled" }, { status: 403 });
            }
            const enrData = enrollmentSnap.data();
            if (enrData?.status !== "active") {
                return NextResponse.json({ error: "Enrollment inactive or suspended" }, { status: 403 });
            }
        }
    }

    // 2. جلب مسار الوسائط الحساس من courses/{courseId}/private/media مع دعم التوافق
    try {
        let videoPath: string | null = null;
        // Private media (written only by save-media after validation) is the source of truth;
        // the legacy fallback to the public course document is not trusted for Bunny Stream GUIDs.
        let fromPrivateMedia = false;

        const privateMediaSnap = await adminDb.doc(`courses/${courseId}/private/media`).get();
        if (privateMediaSnap.exists) {
            const mediaData = privateMediaSnap.data() || {};
            // Match lessonId as string, as number, or fuzzy key
            const matchKey = Object.keys(mediaData).find(k => k?.toString() === lessonId?.toString());
            const lessonMedia = matchKey ? mediaData[matchKey] : mediaData[lessonId];
            if (lessonMedia) {
                videoPath = typeof lessonMedia === "string" ? lessonMedia : (lessonMedia.video_path || lessonMedia.url || null);
                if (videoPath) fromPrivateMedia = true;
            }
        }

        // Fallback to course document modules
        if (!videoPath) {
            const courseRef = adminDb.doc(`courses/${courseId}`);
            const courseSnap = await courseRef.get();
            if (!courseSnap.exists) {
                return NextResponse.json({ error: "Course not found" }, { status: 404 });
            }
            const courseData = courseSnap.data();
            const modules = courseData?.modules || [];

            for (const module of modules) {
                for (const lesson of module.lessons || []) {
                    if (lesson.id?.toString() === lessonId?.toString()) {
                        videoPath = lesson.video_path || lesson.url || null;
                        break;
                    }
                }
                if (videoPath !== null) break;
            }
        }

        if (!videoPath) {
            return NextResponse.json({ error: "Lesson media not found" }, { status: 404 });
        }

        // Decode and normalize videoPath if it was wrapped in /api/storage/sign or similar
        let rawPath = videoPath.trim();
        if (rawPath.includes("/api/storage/sign") || rawPath.includes("storage/sign?")) {
            try {
                const parsed = new URL(rawPath, "https://placeholder.local");
                const extracted = parsed.searchParams.get("url") || parsed.searchParams.get("path");
                if (extracted) {
                    rawPath = decodeURIComponent(extracted);
                }
            } catch {
                const match = rawPath.match(/[?&](?:url|path)=([^&]+)/);
                if (match) rawPath = decodeURIComponent(match[1]);
            }
        }

        // 3. توكن قصير الأجل (15 دقيقة / 900 ثانية فقط)
        const expirationSeconds = 900;
        const expiration = Math.floor(Date.now() / 1000) + expirationSeconds;

        const youtubeId = extractYouTubeId(rawPath);

        const isSupabase = rawPath.startsWith("supabase://") ||
            rawPath.includes("supabase.co") ||
            rawPath.startsWith("videos/") ||
            rawPath.startsWith("files/") ||
            rawPath.startsWith("courses/") ||
            rawPath.startsWith("/videos/") ||
            rawPath.startsWith("/files/");

        if (youtubeId) {
            const token = obfuscate(youtubeId);
            return NextResponse.json({
                type: "youtube",
                token,
                embed: true,
                origin: new URL(request.url).origin,
            });
        } else if (rawPath.includes("drive.google.com")) {
            // Extract file ID to prevent leaking any raw query strings or view parameters
            const match = rawPath.match(/\/file\/d\/([a-zA-Z0-9_-]+)/) || rawPath.match(/id=([a-zA-Z0-9_-]+)/);
            const fileId = match ? match[1] : null;
            const driveEmbedUrl = fileId 
                ? `https://drive.google.com/file/d/${fileId}/preview`
                : rawPath.replace(/\/view(\?.*)?$/, "/preview").replace(/\/edit(\?.*)?$/, "/preview");
            return NextResponse.json({ type: "drive", url: driveEmbedUrl, embed: true });
        } else if (isSupabase) {
            // Security: only our own Supabase project, and only paths inside THIS course's folders
            const { supabaseAdmin, SUPABASE_BUCKET } = await import("@/lib/supabase/admin");
            const cleanStoragePath = extractStoragePath(rawPath, SUPABASE_BUCKET);
            if (!cleanStoragePath || !isCourseScopedPath(cleanStoragePath, courseId)) {
                return NextResponse.json({ error: "الملف لا ينتمي لهذا الكورس" }, { status: 403 });
            }

            const { data: signedData, error: signErr } = await supabaseAdmin.storage
                .from(SUPABASE_BUCKET)
                .createSignedUrl(cleanStoragePath, expirationSeconds);

            if (signErr || !signedData?.signedUrl) {
                console.error("Supabase createSignedUrl error:", signErr);
                return NextResponse.json({ error: "فشل إنشاء رابط الفيديو الآمن" }, { status: 500 });
            }

            if (user.role !== "instructor" && user.role !== "teacher_assistant") logServerActivity({
                action: "video_token_generated",
                category: "course",
                title: "مشاهدة فيديو (مباشر)",
                description: `قام الطالب "${user.profile?.full_name || user.email}" بطلب رابط مشاهدة مباشر لكورس (${courseId})`,
                status: "info",
                user_id: user.uid,
                user_name: user.profile?.full_name || user.email || "طالب",
                user_email: user.email || "",
                user_role: (user.role as any) || "student",
                metadata: { course_id: courseId, storage_path: cleanStoragePath }
            }).catch(() => {});

            return NextResponse.json({ type: "direct", url: signedData.signedUrl });
        } else if (rawPath.startsWith("bunny_stream://")) {
            const guid = rawPath.split("://")[1];
            if (!BUNNY_GUID_RE.test(guid)) {
                return NextResponse.json({ error: "Invalid stream identifier" }, { status: 400 });
            }
            // A GUID can't be proven to belong to this course unless it came from the validated private media map
            if (!fromPrivateMedia) {
                return NextResponse.json({ error: "الفيديو لا ينتمي لهذا الكورس" }, { status: 403 });
            }

            const securityKey = BUNNY_CONFIG.SECURITY_KEY;
            const libraryId = BUNNY_CONFIG.VIDEO_LIBRARY_ID;
            
            if (!securityKey || !libraryId) {
                return NextResponse.json({ error: "Video configuration missing" }, { status: 500 });
            }
            
            const tokenInput = securityKey + guid + expiration.toString();
            const token = crypto.createHash('sha256').update(tokenInput).digest('hex');
            const embedUrl = `https://iframe.mediadelivery.net/embed/${libraryId}/${guid}?token=${token}&expires=${expiration}&autoplay=true`;
            
            if (user.role !== "instructor" && user.role !== "teacher_assistant") logServerActivity({
                action: "video_token_generated",
                category: "course",
                title: "مشاهدة درس فيديو (Bunny)",
                description: `قام الطالب "${user.profile?.full_name || user.email}" ببدء تشغيل درس فيديو بكورس (${courseId})`,
                status: "info",
                user_id: user.uid,
                user_name: user.profile?.full_name || user.email || "طالب",
                user_email: user.email || "",
                user_role: (user.role as any) || "student",
                metadata: { course_id: courseId, stream_guid: guid }
            }).catch(() => {});

            return NextResponse.json({ 
                type: "stream", 
                url: embedUrl,
                guid: guid
            });
        } else {
            return NextResponse.json({ error: "Unknown video type" }, { status: 422 });
        }
    } catch {
        return NextResponse.json({ error: "Internal error" }, { status: 500 });
    }
}
