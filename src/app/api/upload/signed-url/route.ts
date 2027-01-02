import { NextRequest, NextResponse } from "next/server"
import { supabaseAdmin, SUPABASE_BUCKET } from "@/lib/supabase/admin"
import { getActiveServerAuth, logActor, logRouteFailure } from "@/lib/server-auth"
import { logServerActivity } from "@/lib/server-activity-logger"
import { isStaffRole } from "@/lib/permissions"
import { checkRateLimitAsync } from "@/lib/rate-limiter"
import { hasDepartment, resolveTeacher } from "@/lib/teacher-auth"
import { logTeacher } from "@/lib/teacher-log"
import { checkCourseOwnership, normalizeImageMime, withImageExtension } from "@/lib/media-security"

export const runtime = 'nodejs'

// Maximum file size limits per folder
const SIZE_LIMITS: Record<string, number> = {
    avatars: 5 * 1024 * 1024,         // 5MB
    payment_proofs: 5 * 1024 * 1024,  // 5MB
    thumbnails: 10 * 1024 * 1024,     // 10MB
    questions: 10 * 1024 * 1024,      // 10MB
    files: 100 * 1024 * 1024,         // 100MB
    videos: 1024 * 1024 * 1024,       // 1GB
}

// Allowed MIME types per folder
const ALLOWED_TYPES: Record<string, string[]> = {
    avatars: ["image/jpeg", "image/png", "image/webp"],
    payment_proofs: ["image/jpeg", "image/png", "image/webp"],
    thumbnails: ["image/jpeg", "image/png", "image/webp"],
    questions: ["image/jpeg", "image/png", "image/webp"],
    files: [
        "application/pdf",
        "image/jpeg",
        "image/png",
        "image/webp",
        "application/msword",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    ],
    videos: ["video/mp4", "video/webm", "video/quicktime", "video/x-msvideo"],
}

/**
 * Generate a signed upload URL for direct client-to-Supabase upload.
 * This bypasses Vercel's 4.5MB body size limit entirely.
 * 
 * Flow: Client requests signed URL → Client uploads directly to Supabase Storage → No Vercel limit
 */
export async function POST(request: NextRequest) {
    const signedIn = await getActiveServerAuth(request)
    let user = signedIn
    if (!user || !signedIn) {
        return NextResponse.json({ error: "يجب تسجيل الدخول أولاً" }, { status: 401 })
    }
    if (user.status === "blocked" || user.status === "suspended") {
        return NextResponse.json({ error: "الحساب موقوف، لا يمكنك رفع ملفات" }, { status: 403 })
    }

    if (!(await checkRateLimitAsync(`upload_${signedIn.uid}`, 60, 60 * 60)).success) {
        return NextResponse.json({ error: "رفعت ملفات كتير، استنى شوية وكمّل" }, { status: 429 })
    }

    const body = await request.json().catch(() => ({}))
    const { fileName, folder, courseId, contentType, fileSize } = body

    if (!fileName || !folder || !contentType) {
        return NextResponse.json({ error: "بيانات ناقصة (fileName, folder, contentType)" }, { status: 400 })
    }

    // Validate folder
    const rawFolder = (folder || 'files').toLowerCase()
    const validFolders = ["avatars", "payment_proofs", "thumbnails", "questions", "files", "videos"]
    if (!validFolders.includes(rawFolder)) {
        return NextResponse.json({ error: "مجلد الرفع غير صالح" }, { status: 400 })
    }

    // Students and staff only send small pictures, which go through /api/upload/supabase where the content itself is checked
    if (signedIn.role === "student" || isStaffRole(signedIn.role)) {
        return NextResponse.json({ error: "غير مصرح لك برفع الملفات في هذا القسم" }, { status: 403 })
    }

    // Role-based permissions
    // Teacher's team: course files go in as the teacher's own (content department only); a member's photo stays his
    const teacher = rawFolder !== "avatars" && (user.role === "teacher_assistant" || user.role === "instructor") ? await resolveTeacher(user) : null
    if (user.role === "teacher_assistant" && rawFolder !== "avatars") {
        if (!teacher || !hasDepartment(teacher, "content")) {
            return NextResponse.json({ error: "غير مصرح لك برفع الملفات في هذا القسم" }, { status: 403 })
        }
        user = teacher
    }
    if (user.role === "student") {
        if (rawFolder !== "avatars" && rawFolder !== "payment_proofs") {
            return NextResponse.json({ 
                error: "غير مصرح للطلاب برفع الملفات في هذا القسم" 
            }, { status: 403 })
        }
    } else if (user.role === "instructor") {
        if (rawFolder === "payment_proofs") {
            return NextResponse.json({ error: "إيصالات الشحن مخصصة للطلاب فقط" }, { status: 403 })
        }
    } else if (isStaffRole(user.role)) {
        // Staff (backoffice) accounts may only upload their own profile picture; content/media uploads stay admin/instructor only
        if (rawFolder !== "avatars") {
            return NextResponse.json({ error: "غير مصرح لك برفع الملفات في هذا القسم" }, { status: 403 })
        }
    }

    // Validate MIME type
    const allowedMimes = ALLOWED_TYPES[rawFolder] || []
    const baseContentType = String(contentType || "").split(";")[0].trim().toLowerCase()
    const isAllowedMime = allowedMimes.includes(baseContentType)
    if (!isAllowedMime) {
        return NextResponse.json({ 
            error: `نوع الملف (${contentType}) غير مدعوم في مجلد ${rawFolder}` 
        }, { status: 400 })
    }

    // Validate file size
    const maxLimit = SIZE_LIMITS[rawFolder] || (10 * 1024 * 1024)
    if (!(Number(fileSize) > 0)) {
        return NextResponse.json({ error: "حجم الملف غير معروف" }, { status: 400 })
    }
    if (Number(fileSize) > maxLimit) {
        const mb = Math.round(maxLimit / (1024 * 1024))
        return NextResponse.json({ 
            error: `حجم الملف يتجاوز الحد الأقصى (${mb} ميجابايت)` 
        }, { status: 400 })
    }

    // Sanitize file name
    const cleanFileName = fileName.replace(/[^a-zA-Z0-9.\-_]/g, '_')
    if (!cleanFileName || cleanFileName.includes('..')) {
        return NextResponse.json({ error: "اسم الملف غير صالح" }, { status: 400 })
    }

    // Course-bound folders: courseId is required for videos/files and must belong to the uploader
    const needsCourse = rawFolder === "videos" || rawFolder === "files"
    if (needsCourse || courseId) {
        const ownErr = await checkCourseOwnership(courseId, user)
        if (ownErr) {
            return NextResponse.json({ error: ownErr }, { status: 403 })
        }
    }

    // Image folders: whitelisted image types only, extension forced to match
    const isImageFolder = ["avatars", "payment_proofs", "thumbnails", "questions"].includes(rawFolder)
    const declaredImageMime = isImageFolder ? normalizeImageMime(contentType) : null
    if (isImageFolder && !declaredImageMime) {
        return NextResponse.json({ error: "يسمح فقط بصور PNG أو JPEG أو WEBP" }, { status: 400 })
    }
    const finalFileName = declaredImageMime ? withImageExtension(cleanFileName, declaredImageMime) : cleanFileName

    // Build storage path
    const timestamp = Date.now()
    let storagePath = ""

    if (rawFolder === "avatars") {
        storagePath = `avatars/avatar_${user.uid}_${timestamp}_${finalFileName}`
    } else if (rawFolder === "payment_proofs") {
        storagePath = `payment_proofs/proof_${user.uid}_${timestamp}_${finalFileName}`
    } else if (rawFolder === "thumbnails") {
        storagePath = courseId 
            ? `thumbnails/course_${courseId}_${timestamp}_${finalFileName}`
            : `thumbnails/thumb_${user.uid}_${timestamp}_${finalFileName}`
    } else if (rawFolder === "questions") {
        storagePath = `questions/q_${user.uid}_${timestamp}_${finalFileName}`
    } else if (rawFolder === "videos") {
        storagePath = courseId
            ? `videos/courses/${courseId}/${timestamp}_${finalFileName}`
            : `videos/instructor_${user.uid}/${timestamp}_${finalFileName}`
    } else {
        storagePath = courseId
            ? `files/courses/${courseId}/${timestamp}_${finalFileName}`
            : `files/instructor_${user.uid}/${timestamp}_${finalFileName}`
    }

    try {
        // Create a signed upload URL (valid for 10 minutes)
        const { data, error } = await supabaseAdmin.storage
            .from(SUPABASE_BUCKET)
            .createSignedUploadUrl(storagePath)

        if (error || !data) {
            console.error("Signed upload URL error:", error)
            return NextResponse.json({ error: `فشل إنشاء رابط الرفع: ${error?.message}` }, { status: 500 })
        }

        // Build the final URL that will be used after upload completes
        let finalUrl = ""
        if (rawFolder === "avatars") {
            finalUrl = `/api/storage/avatar?path=${encodeURIComponent(storagePath)}`
        } else if (rawFolder === "thumbnails") {
            finalUrl = `/api/storage/thumbnail?path=${encodeURIComponent(storagePath)}`
        } else {
            // For videos, files, and questions: store clean storagePath (e.g. videos/courses/...)
            // This is recognized by /api/video/token and all platform streaming routes
            finalUrl = storagePath
        }

        if (teacher) await logTeacher(teacher, { dept: "content", action: "file_uploaded", title: "رفع ملف", description: `رفع "${finalFileName}" (${rawFolder === "videos" ? "فيديو" : rawFolder === "files" ? "ملف" : "صورة"})`, target_id: courseId || undefined }, request)
        else await logServerActivity({
            action: "file_upload_started",
            category: rawFolder === "avatars" ? "client" : "course",
            title: "بدء رفع ملف",
            description: `أنشأ ${user.profile?.full_name || user.email} رابط رفع للملف "${finalFileName}" في مجلد ${rawFolder}${courseId ? ` للكورس ${courseId}` : ""}`,
            status: "info",
            ...logActor(user),
            metadata: { folder: rawFolder, storage_path: storagePath, course_id: courseId || null },
        }, request)

        return NextResponse.json({
            success: true,
            signedUrl: data.signedUrl,
            token: data.token,
            storagePath,
            finalUrl,
            bucket: SUPABASE_BUCKET,
            folder: rawFolder,
        })
    } catch (err: any) {
        console.error("Signed URL generation error:", err)
        await logRouteFailure(request, {
            action: "upload_url_failed",
            category: "system",
            title: "فشل إنشاء رابط رفع",
            description: "تعذر إنشاء رابط رفع موقّع للملف",
            error: err,
            user: signedIn,
        })
        return NextResponse.json({ error: "خطأ داخلي أثناء إنشاء رابط الرفع" }, { status: 500 })
    }
}
