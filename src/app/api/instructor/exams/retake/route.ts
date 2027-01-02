import { NextResponse } from "next/server"
import { logRouteFailure } from "@/lib/server-auth"
import { getTeacherAuth } from "@/lib/teacher-auth"
import { logTeacher } from "@/lib/teacher-log"
import { checkRateLimitAsync } from "@/lib/rate-limiter"
import { grantRetake } from "@/lib/retakes"

const ID = /^[\w-]{1,80}$/

/** POST /api/instructor/exams/retake { studentId, courseId, lessonId, reason } — teacher (own course) or admin. */
export async function POST(request: Request) {
    const user = await getTeacherAuth(request, ["students", "grading", "support"], { admin: true })
    if (!user) {
        return NextResponse.json({ error: "غير مصرح" }, { status: 403 })
    }
    try {
        if (!(await checkRateLimitAsync(`retake_${user.actor.uid}`, 30, 60)).success) {
            return NextResponse.json({ error: "طلبات كتير، استنى دقيقة" }, { status: 429 })
        }
        const { studentId, courseId, lessonId, reason } = (await request.json().catch(() => ({}))) || {}
        if (![studentId, courseId, lessonId].every((x) => ID.test(String(x || "")))) {
            return NextResponse.json({ error: "بيانات غير صالحة" }, { status: 400 })
        }
        const r = await grantRetake(
            { studentId: String(studentId), courseId: String(courseId), lessonId: String(lessonId), reason, by: { uid: user.actor.uid, name: user.actor.name, role: user.role === "admin" ? "admin" : "instructor", teacherId: user.uid } },
            request,
        )
        if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status })
        if (user.role !== "admin") {
            await logTeacher(user, { dept: "students", action: "exam_retake_granted", title: "السماح بإعادة امتحان", description: `${r.studentName || "طالب"} يقدر يدخل المحاولة رقم ${r.attempt}. السبب: ${String(reason || "").trim().slice(0, 300)}`, target_id: String(studentId), target_name: r.studentName || undefined }, request)
        }
        return NextResponse.json({ ok: true, attempt: r.attempt })
    } catch (error) {
        await logRouteFailure(request, { action: "exam_retake_failed", category: "course", title: "فشل السماح بالإعادة", description: "تعذر السماح بإعادة الامتحان", error, user: user.real })
        return NextResponse.json({ error: "حصل خطأ" }, { status: 500 })
    }
}
