import { NextResponse } from "next/server"
import { adminDb } from "@/lib/firebase/admin"
import { logRouteFailure } from "@/lib/server-auth"
import { getTeacherAuth } from "@/lib/teacher-auth"
import { checkRateLimitAsync } from "@/lib/rate-limiter"
import { buildInsights } from "@/lib/student-insights"
import { loadContent, withContent } from "@/lib/course-content"

export const dynamic = "force-dynamic"
const ID = /^[\w-]{1,128}$/

/**
 * GET /api/instructor/students/insights?studentId= → level, weak points, exam details, watching.
 * This teacher's courses only (or the teacher the member works for); platform admins are not let in.
 * Answer keys are used here and never returned.
 */
export async function GET(request: Request) {
    const user = await getTeacherAuth(request, ["students", "grading"])
    if (!user) return NextResponse.json({ error: "غير مصرح" }, { status: 403 })
    const studentId = new URL(request.url).searchParams.get("studentId") || ""
    if (!ID.test(studentId)) return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 })
    try {
        if (!(await checkRateLimitAsync(`insights_${user.actor.uid}`, 60, 60)).success) return NextResponse.json({ error: "طلبات كتير، استنى دقيقة" }, { status: 429 })
        const mine = (col: string) => adminDb.collection(col).where("instructor_id", "==", user.uid).where("student_id", "==", studentId).get()
        const rows = (s: FirebaseFirestore.QuerySnapshot): any[] => s.docs.map((d) => ({ ...d.data(), id: d.id }))
        const enrollments = rows(await mine("enrollments"))
        if (!enrollments.length) return NextResponse.json({ error: "الطالب غير مسجل في أي من كورساتك" }, { status: 403 })

        const ids = [...new Set(enrollments.map((e) => String(e.course_id)))]
        const [courseSnaps, keySnaps, submissions, watch, questions, contents] = await Promise.all([
            Promise.all(ids.map((id) => adminDb.doc(`courses/${id}`).get())),
            Promise.all(ids.map((id) => adminDb.doc(`courses/${id}/private/exam_answers`).get())),
            mine("submissions").then(rows),
            mine("video_watch").then(rows),
            adminDb.collection("video_question_progress").where("student_id", "==", studentId).get().then(rows),
            Promise.all(ids.map(loadContent)).then((list) => Object.fromEntries(list.map((c, i) => [ids[i], c]))),
        ])
        const courses = courseSnaps.filter((c) => c.exists && c.data()?.instructor_id === user.uid).map((c) => ({ ...withContent(c.data()!, contents[c.id]), id: c.id }))
        const keys = Object.fromEntries(keySnaps.map((k, i) => [ids[i], (k.data() || {}) as any]))
        return NextResponse.json(buildInsights({ courses, keys, enrollments, submissions, watch, videoQuestions: questions, now: Date.now() }))
    } catch (error) {
        await logRouteFailure(request, { action: "student_insights_failed", category: "course", title: "فشل تقييم الطالب", description: "تعذر حساب تقييم الطالب ونقاط ضعفه", error, user: user.real })
        return NextResponse.json({ error: "التقييم ما حمّلش، جرّب تاني" }, { status: 500 })
    }
}
