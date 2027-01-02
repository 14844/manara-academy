import { NextRequest, NextResponse } from "next/server"
import { BUNNY_CONFIG } from "@/lib/bunny/config"
import { getServerAuth } from "@/lib/server-auth"
import { canReviewCourseContent } from "@/lib/media-security"
import { hasDepartment, resolveTeacher } from "@/lib/teacher-auth"
import { adminDb } from "@/lib/firebase/admin"
import { loadContent } from "@/lib/course-content"
import { studentOnVpn, VPN_ON } from "@/lib/vpn"
import { EXAM_RUNNING, runningExam } from "@/lib/exam-attempts"
import { checkRateLimitAsync } from "@/lib/rate-limiter"
import { PDFDocument, StandardFonts, rgb, degrees } from "pdf-lib"
import { logServerActivity } from "@/lib/server-activity-logger"

export const runtime = 'nodejs'

const INLINE_TYPES = ["application/pdf", "image/png", "image/jpeg", "image/webp", "video/mp4", "video/webm", "video/quicktime"]

function buildAssetHeaders(rawType: string, cleanPath: string): Record<string, string> {
    const base = String(rawType || "").split(";")[0].trim().toLowerCase()
    const isInline = INLINE_TYPES.includes(base)
    const fileName = (cleanPath.split("/").pop() || "file").replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 100)
    const headers: Record<string, string> = {
        'Content-Type': isInline ? base : 'application/octet-stream',
        'Cache-Control': 'private, no-cache, no-store, must-revalidate',
        'X-Content-Type-Options': 'nosniff',
        'Content-Disposition': `${isInline ? 'inline' : 'attachment'}; filename="${fileName}"`,
    }
    // A sandbox CSP stops Chrome's built-in PDF viewer; PDFs are validated server-side and served as application/pdf + nosniff.
    if (base !== 'application/pdf') headers['Content-Security-Policy'] = "default-src 'none'; sandbox"
    return headers
}


/** Stamp every page with the student's code + email (Latin only: pdf-lib standard fonts). */
async function stampPdf(bytes: ArrayBuffer, user: { uid: string; email?: string; profile?: any }): Promise<Uint8Array> {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true })
    if (doc.getPageCount() > PDF_MAX_PAGES) throw new Error("PDF_TOO_LONG")
    const font = await doc.embedFont(StandardFonts.HelveticaBold)
    const code = String(user.profile?.student_id || user.profile?.studentId || user.uid)
    const email = user.email || user.profile?.email || ""
    const label = ["MANARA ACADEMY", code, email].filter(Boolean).join("  |  ").replace(/[^ -~]/g, "")
    for (const page of doc.getPages()) {
        const { width, height } = page.getSize()
        const size = Math.max(12, Math.min(width, height) / 28)
        for (let i = 0; i < 5; i++) {
            page.drawText(label, {
                x: width * 0.05,
                y: height * (0.08 + i * 0.2),
                size,
                font,
                color: rgb(0.45, 0.45, 0.45),
                opacity: 0.22,
                rotate: degrees(28),
            })
        }
        page.drawText(`Licensed to: ${label}`, { x: 14, y: 10, size: 8, font, color: rgb(0.3, 0.3, 0.3), opacity: 0.7 })
    }
    return await doc.save()
}

/** https://<project>.supabase.co/storage/v1/object/{sign|public|authenticated}/<bucket>/<path>?token=… → <path> (our project only) */
function supabaseObjectPath(url: string): string | null {
    const base = process.env.NEXT_PUBLIC_SUPABASE_URL
    if (!base || !url.startsWith("https://")) return null
    try {
        const u = new URL(url)
        if (u.host !== new URL(base).host) return null
        const m = u.pathname.match(/^\/storage\/v1\/object\/(?:sign|public|authenticated)\/[^/]+\/(.+)$/)
        return m ? decodeURIComponent(m[1]) : null
    } catch {
        return null
    }
}

const PDF_MAX_BYTES = 30 * 1024 * 1024
const PDF_MAX_PAGES = 500

function looksLikePdf(buf: ArrayBuffer): boolean {
    const head = new Uint8Array(buf.slice(0, 5))
    return String.fromCharCode(...head) === "%PDF-"
}

async function respondAsset(
    body: ArrayBuffer,
    rawType: string,
    cleanPath: string,
    download: boolean,
    downloadName: string,
    user: { uid: string; email?: string; role?: string; profile?: any },
): Promise<NextResponse> {
    // A file labelled application/pdf must really be a PDF, otherwise it is served as a sandboxed attachment.
    const declared = String(rawType || "").split(";")[0].trim().toLowerCase()
    const effectiveType = declared === "application/pdf" && !looksLikePdf(body) ? "application/octet-stream" : rawType
    const headers = buildAssetHeaders(effectiveType, cleanPath)
    const isPdf = headers['Content-Type'] === 'application/pdf'

    // Students always receive a stamped copy (inline view and download), so a leaked file points to its owner.
    const stampInline = isPdf && user.role !== "admin" && user.role !== "instructor"
    if (!download && !stampInline) return new NextResponse(body, { headers })

    let out: BodyInit = body
    if (isPdf) {
        if (body.byteLength > PDF_MAX_BYTES) {
            return new NextResponse("الملف كبير جداً للعرض المحمي", { status: 413 })
        }
        if (!(await checkRateLimitAsync(`pdf_stamp_${user.uid}`, 40, 60)).success) {
            return new NextResponse("Too many requests", { status: 429 })
        }
        try {
            out = (await stampPdf(body, user)) as unknown as BodyInit
        } catch (err) {
            if (err instanceof Error && err.message === "PDF_TOO_LONG") {
                return new NextResponse("الملف كبير جداً للعرض المحمي", { status: 413 })
            }
            return new NextResponse("تعذر تجهيز الملف", { status: 500 })
        }
    }

    if (download) {
        const safeName = (downloadName || cleanPath.split("/").pop() || "file").replace(/[\\/:*?"<>|\r\n]/g, "_").slice(0, 120)
        const ascii = safeName.replace(/[^A-Za-z0-9._-]/g, "_") || "file"
        headers['Content-Disposition'] = `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(safeName)}`
    }

    // a teacher side opening its own files is not platform business
    if (user.role !== "instructor" && user.role !== "teacher_assistant") logServerActivity({
        action: download ? "file_downloaded" : "file_viewed",
        category: "course",
        title: download ? "تحميل ملف تعليمي" : "استعراض ملف تعليمي",
        description: `قام المستخدم "${user.profile?.full_name || user.email}" بـ (${download ? "تحميل" : "عرض"}) الملف "${cleanPath.split("/").pop() || cleanPath}"`,
        status: "info",
        user_id: user.uid,
        user_name: user.profile?.full_name || user.email || "مستخدم",
        user_email: user.email || "",
        user_role: (user.role as any) || "student",
        metadata: { path: cleanPath, is_download: download, is_pdf: isPdf }
    }).catch(() => {});

    return new NextResponse(out, { headers })
}

export async function GET(request: NextRequest) {
    const user = await getServerAuth(request)
    if (!user || user.status === "blocked" || user.status === "suspended") {
        return new NextResponse("Unauthorized", { status: 401 })
    }

    const { searchParams } = new URL(request.url)
    const rawUrl = searchParams.get('url')
    const wantsDownload = searchParams.get('download') === '1'
    const downloadName = searchParams.get('name') || ""
    
    if (!rawUrl) return new NextResponse("Missing URL", { status: 400 })

    // Decode and normalize path (handle %2e%2e, double encoding, and traversal)
    let decodedUrl = rawUrl
    while (decodedUrl.includes("%")) {
        try {
            const next = decodeURIComponent(decodedUrl)
            if (next === decodedUrl) break
            decodedUrl = next
        } catch {
            break
        }
    }

    if (decodedUrl.includes("..") || decodedUrl.includes("\0")) {
        return new NextResponse("Invalid Path", { status: 400 })
    }

    try {
        const pullZoneHost = new URL(BUNNY_CONFIG.PULL_ZONE_URL || "https://manara-academy.b-cdn.net").host
        let path = ""

        if (decodedUrl.includes(pullZoneHost)) {
            path = new URL(decodedUrl).pathname
        } else if (supabaseObjectPath(decodedUrl)) {
            // Older uploads stored a short-lived Supabase signed URL; serve the underlying object through our own checks
            path = supabaseObjectPath(decodedUrl)!
        } else if (decodedUrl.startsWith('https://storage.bunnycdn.com')) {
            const parts = decodedUrl.split('/')
            path = '/' + parts.slice(4).join('/')
        } else if (!decodedUrl.startsWith('http://') && !decodedUrl.startsWith('https://')) {
            path = decodedUrl
        } else {
            return new NextResponse("Invalid or unsupported URL", { status: 400 })
        }

        const cleanPath = path.split('?')[0].replace(/^\/+/, '')
        if (cleanPath.includes('..') || cleanPath.includes('\0')) {
            return new NextResponse("Invalid Path", { status: 400 })
        }

        // Lesson files stay closed during an exam; the pictures inside its questions don't
        if (!/^(questions|avatars|thumbnails|payment_proofs)\//.test(cleanPath)) {
            if (studentOnVpn(request, user)) return new NextResponse(VPN_ON.error, { status: 403 })
            if (await runningExam(user)) return new NextResponse(EXAM_RUNNING.error, { status: 423 })
        }

        // Strict course-specific authorization
        if (user.role !== "admin") {
            const reqCourseId = searchParams.get('courseId')
            // Content reviewers: read-only view of course content without enrollment (all other checks still apply)
            const isContentReviewer = canReviewCourseContent(user)
            // A team member opens his teacher's course files (content) or question images (content / grading / students)
            const team = user.role === "teacher_assistant" ? await resolveTeacher(user) : null
            const filesUid = !team ? user.uid : hasDepartment(team, "content") ? team.uid : ""
            const questionsUid = !team ? user.uid : hasDepartment(team, ["content", "grading", "students"]) ? team.uid : ""

            if (cleanPath.startsWith('courses/') || cleanPath.startsWith('files/courses/') || cleanPath.startsWith('videos/courses/')) {
                let courseId = ""
                if (cleanPath.startsWith('courses/')) {
                    courseId = cleanPath.split('/')[1]
                } else if (cleanPath.startsWith('files/courses/')) {
                    courseId = cleanPath.split('/')[2]
                } else if (cleanPath.startsWith('videos/courses/')) {
                    courseId = cleanPath.split('/')[2]
                }

                if (!courseId || !/^[\w-]+$/.test(courseId)) {
                    return new NextResponse("Invalid Course ID", { status: 400 })
                }

                const courseDoc = await adminDb.collection("courses").doc(courseId).get()
                if (!courseDoc.exists) {
                    return new NextResponse("Course not found", { status: 404 })
                }

                const isCourseInstructor = courseDoc.data()?.instructor_id === filesUid
                if (!isCourseInstructor && !isContentReviewer) {
                    const enrollmentDoc = await adminDb.collection("enrollments").doc(`${user.uid}_${courseId}`).get()
                    if (!enrollmentDoc.exists || enrollmentDoc.data()?.status !== "active") {
                        return new NextResponse("Forbidden: ليس لديك اشتراك نشط في هذا الكورس", { status: 403 })
                    }
                }
            } else if (filesUid && (cleanPath.startsWith(`instructor_${filesUid}_`) || cleanPath.startsWith(`files/instructor_${filesUid}/`) || cleanPath.startsWith(`videos/instructor_${filesUid}/`))) {
                // Instructor accessing their own uploaded assets
            } else if (cleanPath.startsWith('instructor_') || cleanPath.startsWith('files/instructor_') || cleanPath.startsWith('videos/instructor_')) {
                // Must specify courseId and be actively enrolled in THAT specific course
                let instructorUid = ""
                if (cleanPath.startsWith('instructor_')) {
                    instructorUid = cleanPath.split('_')[1]
                } else {
                    const parts = cleanPath.split('/')
                    instructorUid = parts[1]?.split('_')[1] || ""
                }

                if (!instructorUid) {
                    return new NextResponse("Forbidden", { status: 403 })
                }

                if (!reqCourseId || !/^[\w-]+$/.test(reqCourseId)) {
                    return new NextResponse("Forbidden: يجب تحديد معرّف الكورس للوصول إلى هذا الملف", { status: 403 })
                }

                // Verify the course belongs to this instructor
                const cSnap = await adminDb.collection("courses").doc(reqCourseId).get()
                if (!cSnap.exists || cSnap.data()?.instructor_id !== instructorUid) {
                    return new NextResponse("Forbidden: الملف لا ينتمي إلى الكورس المحدد", { status: 403 })
                }

                // Verify the student has an active enrollment in THIS specific course (content reviewers: view-only bypass)
                if (!isContentReviewer) {
                    const enrSnap = await adminDb.collection("enrollments").doc(`${user.uid}_${reqCourseId}`).get()
                    if (!enrSnap.exists || enrSnap.data()?.status !== "active") {
                        return new NextResponse("Forbidden: ليس لديك اشتراك نشط في هذا الكورس", { status: 403 })
                    }
                }

                // Bind the asset to THIS course: it must be referenced by one of the course's lessons
                const mediaSnap = await adminDb.doc(`courses/${reqCourseId}/private/media`).get()
                const mediaValues: string[] = []
                for (const v of Object.values(mediaSnap.data() || {})) {
                    if (typeof v === "string") mediaValues.push(v)
                    else if (v && typeof v === "object") {
                        const m = v as { video_path?: unknown; url?: unknown }
                        if (typeof m.video_path === "string") mediaValues.push(m.video_path)
                        if (typeof m.url === "string") mediaValues.push(m.url)
                    }
                }
                const isReferenced = mediaValues.some(val => {
                    let decoded = val
                    try { decoded = decodeURIComponent(val) } catch {}
                    const plain = supabaseObjectPath(decoded) || decoded.split("?")[0]
                    return plain.replace(/^supabase:\/\//, "").replace(/^\/+/, "") === cleanPath ||
                        decoded.includes(`url=${cleanPath}`) || decoded.endsWith(`/${cleanPath}`)
                })
                if (!isReferenced) {
                    return new NextResponse("Forbidden: الملف لا ينتمي إلى الكورس المحدد", { status: 403 })
                }
            } else if (cleanPath.startsWith('questions/')) {
                // Question images: questions/q_<uploaderUid>_<ts>_<name> (no course id in the path).
                // The uploader may always view their own; anyone else must name the course (courseId),
                // which must belong to the uploader, reference this image in its lessons, and be
                // accessible to the caller (course instructor, content reviewer, or active enrollment).
                const uploaderMatch = cleanPath.match(/^questions\/q_([A-Za-z0-9]+)_/)
                const uploaderUid = uploaderMatch ? uploaderMatch[1] : ""
                if (!uploaderUid) {
                    return new NextResponse("Forbidden", { status: 403 })
                }
                if (uploaderUid !== questionsUid) {
                    if (!reqCourseId || !/^[\w-]+$/.test(reqCourseId)) {
                        return new NextResponse("Forbidden: يجب تحديد معرّف الكورس للوصول إلى هذا الملف", { status: 403 })
                    }
                    const qCourseSnap = await adminDb.collection("courses").doc(reqCourseId).get()
                    const qCourse = qCourseSnap.exists ? qCourseSnap.data() || {} : null
                    if (!qCourse || qCourse.instructor_id !== uploaderUid || !JSON.stringify([qCourse.modules || [], await loadContent(reqCourseId)]).includes(cleanPath)) {
                        return new NextResponse("Forbidden: الملف لا ينتمي إلى الكورس المحدد", { status: 403 })
                    }
                    const isQCourseInstructor = qCourse.instructor_id === questionsUid
                    if (!isQCourseInstructor && !isContentReviewer) {
                        const enrSnap = await adminDb.collection("enrollments").doc(`${user.uid}_${reqCourseId}`).get()
                        if (!enrSnap.exists || enrSnap.data()?.status !== "active") {
                            return new NextResponse("Forbidden: ليس لديك اشتراك نشط في هذا الكورس", { status: 403 })
                        }
                    }
                }
            } else if (cleanPath.startsWith('avatars/') || cleanPath.startsWith('thumbnails/')) {
                // Public assets accessible to authenticated users
            } else if (cleanPath.startsWith('payment_proofs/')) {
                // Payment proof receipts: only the student who uploaded or admin can access
                const isStudentOwner = cleanPath.includes(`_${user.uid}_`)
                if (!isStudentOwner) {
                    return new NextResponse("Forbidden", { status: 403 })
                }
            } else {
                return new NextResponse("Forbidden", { status: 403 })
            }
        }

        // 1. Try Supabase Storage first
        try {
            const { supabaseAdmin, SUPABASE_BUCKET, SUPABASE_PUBLIC_BUCKET } = await import("@/lib/supabase/admin")
            const bucketToUse = cleanPath.startsWith('avatars/') ? SUPABASE_PUBLIC_BUCKET : SUPABASE_BUCKET
            const { data: fileData, error: downloadError } = await supabaseAdmin.storage
                .from(bucketToUse)
                .download(cleanPath)

            if (fileData && !downloadError) {
                return await respondAsset(await fileData.arrayBuffer(), fileData.type || '', cleanPath, wantsDownload, downloadName, user)
            }
        } catch (supabaseErr) {
            console.warn("Supabase download skipped, falling back to legacy storage:", supabaseErr)
        }

        // 2. Fallback to legacy Bunny Storage for older files
        const accessKey = BUNNY_CONFIG.ACCESS_KEY
        if (!accessKey) {
            return new NextResponse("Asset not found", { status: 404 })
        }

        const storageUrl = `https://${BUNNY_CONFIG.STORAGE_ENDPOINT}/${BUNNY_CONFIG.STORAGE_ZONE_NAME}/${cleanPath}`
        let response = await fetch(storageUrl, {
            method: 'GET',
            headers: {
                'AccessKey': accessKey,
                'accept': '*/*'
            }
        })

        if (!response.ok && BUNNY_CONFIG.STORAGE_ENDPOINT !== "storage.bunnycdn.com") {
            const fallbackUrl = `https://storage.bunnycdn.com/${BUNNY_CONFIG.STORAGE_ZONE_NAME}/${cleanPath}`
            response = await fetch(fallbackUrl, {
                method: 'GET',
                headers: {
                    'AccessKey': accessKey,
                    'accept': '*/*'
                }
            })
        }

        if (!response.ok) {
            return new NextResponse("Asset not found", { status: response.status })
        }

        return await respondAsset(await response.arrayBuffer(), response.headers.get('Content-Type') || '', cleanPath, wantsDownload, downloadName, user)

    } catch {
        return new NextResponse("Error fetching asset", { status: 500 })
    }
}
