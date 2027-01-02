import { NextRequest, NextResponse } from "next/server"
import { supabaseAdmin, SUPABASE_BUCKET, SUPABASE_PUBLIC_BUCKET } from "@/lib/supabase/admin"
import { getActiveServerAuth, logAccessDenied, logActor, logRouteFailure } from "@/lib/server-auth"
import { logServerActivity } from "@/lib/server-activity-logger"
import { isStaffRole } from "@/lib/permissions"
import { checkRateLimitAsync } from "@/lib/rate-limiter"
import { hasDepartment, resolveTeacher } from "@/lib/teacher-auth"
import { logTeacher } from "@/lib/teacher-log"
import { checkCourseOwnership, detectImageMime, normalizeImageMime, withImageExtension } from "@/lib/media-security"

export const runtime = 'nodejs'
export const maxDuration = 300 // 5 minutes for uploads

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

export async function POST(request: NextRequest) {
    const signedIn = await getActiveServerAuth(request)
    let user = signedIn
    if (!user || !signedIn) {
        return NextResponse.json({ error: "يجب تسجيل الدخول أولاً" }, { status: 401 })
    }
    if (user.status === "blocked" || user.status === "suspended") {
        return NextResponse.json({ error: "الحساب موقوف، لا يمكنك رفع ملفات" }, { status: 403 })
    }

    // students and staff only send a receipt or a photo here; teachers build whole courses
    const perHour = signedIn.role === "student" || isStaffRole(signedIn.role) ? 15 : 120
    if (!(await checkRateLimitAsync(`upload_${signedIn.uid}`, perHour, 60 * 60)).success) {
        return NextResponse.json({ error: "رفعت ملفات كتير، استنى شوية وكمّل" }, { status: 429 })
    }

    const { searchParams } = new URL(request.url)
    const rawFileName = searchParams.get('fileName') || 'upload'
    const rawFolder = (searchParams.get('folder') || 'files').toLowerCase()
    const contentType = request.headers.get('content-type') || 'application/octet-stream'

    // Validate folder
    const validFolders = ["avatars", "payment_proofs", "thumbnails", "questions", "files", "videos"]
    if (!validFolders.includes(rawFolder)) {
        return NextResponse.json({ error: "مجلد الرفع غير صالح أو غير مصرح به" }, { status: 400 })
    }

    // Role-based permissions matrix
    // Teacher's team: course files go in as the teacher's own (content department only); a member's photo stays his
    const teacher = rawFolder !== "avatars" && (user.role === "teacher_assistant" || user.role === "instructor") ? await resolveTeacher(user) : null
    if (user.role === "teacher_assistant" && rawFolder !== "avatars") {
        if (!teacher || !hasDepartment(teacher, "content")) {
            return NextResponse.json({ error: "غير مصرح لك برفع الملفات في هذا القسم" }, { status: 403 })
        }
        user = teacher
    }
    if (user.role === "student") {
        // Students are strictly limited to payment proofs and avatars
        if (rawFolder !== "avatars" && rawFolder !== "payment_proofs") {
            logAccessDenied(request, user, `upload:${rawFolder}`, "missing_permission")
            return NextResponse.json({ 
                error: "غير مصرح للطلاب برفع الملفات في هذا القسم (مسموح فقط برفع الصور الشخصية وإيصالات الشحن)" 
            }, { status: 403 })
        }
    } else if (user.role === "instructor") {
        // Instructors can upload course materials, videos, thumbnails, questions, avatars (not payment proofs)
        if (rawFolder === "payment_proofs") {
            logAccessDenied(request, user, `upload:${rawFolder}`, "missing_permission")
            return NextResponse.json({
                error: "إيصالات الشحن مخصصة للطلاب فقط"
            }, { status: 403 })
        }
    } else if (isStaffRole(user.role)) {
        // Staff (backoffice) accounts may only upload their own profile picture; content/media uploads stay admin/instructor only
        if (rawFolder !== "avatars") {
            logAccessDenied(request, user, `upload:${rawFolder}`, "missing_permission")
            return NextResponse.json({ error: "غير مصرح لك برفع الملفات في هذا القسم" }, { status: 403 })
        }
    }

    // Sanitize file name and prevent path traversal
    const cleanFileName = rawFileName.replace(/[^a-zA-Z0-9.\-_]/g, '_')
    if (!cleanFileName || cleanFileName.includes('..')) {
        return NextResponse.json({ error: "اسم الملف غير صالح" }, { status: 400 })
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

    // Validate content length
    const contentLength = Number(request.headers.get('content-length') || 0)
    const maxLimit = SIZE_LIMITS[rawFolder] || (10 * 1024 * 1024)
    if (contentLength > maxLimit) {
        const mb = Math.round(maxLimit / (1024 * 1024))
        return NextResponse.json({ 
            error: `حجم الملف يتجاوز الحد الأقصى المسموح به لهذا القسم (${mb} ميجابايت)` 
        }, { status: 400 })
    }

    const courseId = searchParams.get('courseId')
    // Course-bound folders: courseId is required for videos/files and must belong to the uploader
    const needsCourse = rawFolder === "videos" || rawFolder === "files"
    if (needsCourse || courseId) {
        const ownErr = await checkCourseOwnership(courseId, user)
        if (ownErr) {
            logAccessDenied(request, user, `upload:${rawFolder}:course:${courseId || "-"}`, ownErr)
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

    // Build isolated storage path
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
        // files (PDFs, docs)
        storagePath = courseId
            ? `files/courses/${courseId}/${timestamp}_${finalFileName}`
            : `files/instructor_${user.uid}/${timestamp}_${finalFileName}`
    }

    try {
        const fileBuffer = await request.arrayBuffer()
        if (fileBuffer.byteLength === 0) {
            return NextResponse.json({ error: "الملف فارغ" }, { status: 400 })
        }
        if (fileBuffer.byteLength > maxLimit) {
            const mb = Math.round(maxLimit / (1024 * 1024))
            return NextResponse.json({ error: `حجم الملف يتجاوز ${mb} ميجابايت` }, { status: 400 })
        }

        let verifiedContentType = contentType || 'application/octet-stream'
        if (isImageFolder) {
            const uint8 = new Uint8Array(fileBuffer)
            const detected = detectImageMime(uint8)
            if (!detected) {
                return NextResponse.json({ error: "تنسيق الصورة غير صالح أو لا يتطابق مع ملفات الصور المسموح بها (PNG, JPEG, WEBP)" }, { status: 415 })
            }
            if (detected !== declaredImageMime) {
                return NextResponse.json({ error: "نوع الصورة لا يطابق محتوى الملف" }, { status: 415 })
            }
            verifiedContentType = detected
        }

        // Always upload to the unified main bucket (manara-academy)
        const isAvatar = rawFolder === "avatars"
        const targetBucket = SUPABASE_BUCKET

        // Upload to Supabase Storage
        const { data, error: uploadError } = await supabaseAdmin.storage
            .from(targetBucket)
            .upload(storagePath, fileBuffer, {
                contentType: verifiedContentType,
                upsert: true,
            })

        if (uploadError) {
            console.error("Supabase Storage upload error:", uploadError)
            await logRouteFailure(request, {
                action: "file_upload_failed",
                category: "system",
                title: "فشل رفع ملف",
                description: `تعذر رفع الملف "${finalFileName}" إلى مجلد ${rawFolder}`,
                error: uploadError.message,
                user: signedIn,
                metadata: { folder: rawFolder, course_id: courseId || null },
            })
            return NextResponse.json({ error: `فشل الرفع لمساحة التخزين: ${uploadError.message}` }, { status: 500 })
        }

        // Avatars and Thumbnails: permanent non-expiring URL via platform storage routes
        // Completely free of tokens and expiration dates - works forever (20, 50, 100 years)
        // while keeping the main bucket strictly private against leaks.
        // Protected assets (videos, files, payment_proofs, questions) use short-lived signed URLs (15m)
        let finalUrl = ""
        if (isAvatar) {
            finalUrl = `/api/storage/avatar?path=${encodeURIComponent(storagePath)}`
        } else if (rawFolder === "thumbnails") {
            finalUrl = `/api/storage/thumbnail?path=${encodeURIComponent(storagePath)}`
        } else {
            // Protected asset: store the permanent storage path (never an expiring link).
            // It is always served through /api/storage/sign, which checks enrollment on every request.
            finalUrl = storagePath
        }

        if (teacher) await logTeacher(teacher, { dept: "content", action: "file_uploaded", title: "رفع ملف", description: `رفع "${finalFileName}" (${rawFolder === "videos" ? "فيديو" : rawFolder === "files" ? "ملف" : "صورة"})`, target_id: courseId || undefined }, request)
        else await logServerActivity({
            action: "file_uploaded",
            category: rawFolder === "payment_proofs" ? "financial" : (rawFolder === "videos" || rawFolder === "files" || rawFolder === "questions" || rawFolder === "thumbnails" ? "course" : "client"),
            title: rawFolder === "payment_proofs" ? "رفع إيصال شحن" : rawFolder === "avatars" ? "رفع صورة شخصية" : "رفع ملف",
            description: `قام ${user.profile?.full_name || user.email} برفع الملف "${finalFileName}" (${Math.round(fileBuffer.byteLength / 1024)} KB) إلى مجلد ${rawFolder}${courseId ? ` للكورس ${courseId}` : ""}`,
            status: "success",
            ...logActor(user),
            metadata: { folder: rawFolder, storage_path: storagePath, bucket: targetBucket, size: fileBuffer.byteLength, content_type: verifiedContentType, course_id: courseId || null },
        }, request)

        return NextResponse.json({
            success: true,
            url: finalUrl,
            storagePath: storagePath,
            bucket: targetBucket,
            type: rawFolder === 'videos' ? 'video' : 'storage'
        })
    } catch (err: any) {
        console.error("Upload API handler error:", err)
        await logRouteFailure(request, {
            action: "file_upload_failed",
            category: "system",
            title: "فشل رفع ملف",
            description: "تعذر رفع ملف إلى مساحة التخزين (Supabase)",
            error: err,
            user: signedIn,
        })
        return NextResponse.json({ error: "خطأ داخلي أثناء معالجة الرفع" }, { status: 500 })
    }
}

