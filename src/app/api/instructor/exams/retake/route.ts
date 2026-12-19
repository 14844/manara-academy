import { NextResponse } from "next/server"
import { getActiveServerAuth, logRouteFailure } from "@/lib/server-auth"
import { checkRateLimitAsync } from "@/lib/rate-limiter"
import { grantRetake } from "@/lib/retakes"

const ID = /^[\w-]{1,80}$/

/** POST /api/instructor/exams/retake { studentId, courseId, lessonId, reason } — teacher (own course) or admin. */
export async function POST(request: Request) {
    const user = await getActiveServerAuth(request)
    if (!user || (user.role !== "instructor" && user.role !== "admin")) {
        return NextResponse.json({ error: "غير مصرح" }, { status: 403 })
    }
    try {
        if (!(await checkRateLimitAsync(`retake_${user.uid}`, 30, 60)).success) {
            return NextResponse.json({ error: "طلبات كتير، استنى دقيقة" }, { status: 429 })
        }
        const { studentId, courseId, lessonId, reason } = (await request.json().catch(() => ({}))) || {}
        if (![studentId, courseId, lessonId].every((x) => ID.test(String(x || "")))) {
            return NextResponse.json({ error: "بيانات غير صالحة" }, { status: 400 })
        }
        const r = await grantRetake(
            { studentId: String(studentId), courseId: String(courseId), lessonId: String(lessonId), reason, by: { uid: user.uid, name: user.profile?.full_name || user.email || "المدرس", role: user.role === "admin" ? "admin" : "instructor" } },
            request,
        )
        if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status })
        return NextResponse.json({ ok: true, attempt: r.attempt })
    } catch (error) {
        await logRouteFailure(request, { action: "exam_retake_failed", category: "course", title: "فشل السماح بالإعادة", description: "تعذر السماح بإعادة الامتحان", error, user })
        return NextResponse.json({ error: "حصل خطأ" }, { status: 500 })
    }
}
