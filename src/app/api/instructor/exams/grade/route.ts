import { NextResponse } from "next/server"
import { getActiveServerAuth, logRouteFailure } from "@/lib/server-auth"
import { adminDb } from "@/lib/firebase/admin"
import { checkRateLimitAsync } from "@/lib/rate-limiter"
import { logServerActivity } from "@/lib/server-activity-logger"
import { loadLesson } from "@/lib/exam-attempts"

const ID = /^[\w-]{1,160}$/

/**
 * POST /api/instructor/exams/grade { submissionId, scores: {qid: number}, notes: {qid: string}, general?: string }
 * Grades essay questions on the server. MCQ points always come from the private answer key
 * (the browser never has it, so grading there used to wipe the MCQ marks).
 */
export async function POST(request: Request) {
    const user = await getActiveServerAuth(request)
    if (!user || (user.role !== "instructor" && user.role !== "admin")) {
        return NextResponse.json({ error: "غير مصرح" }, { status: 403 })
    }
    try {
        if (!(await checkRateLimitAsync(`grade_${user.uid}`, 60, 60)).success) {
            return NextResponse.json({ error: "طلبات كتير، استنى دقيقة" }, { status: 429 })
        }
        const body = (await request.json().catch(() => ({}))) || {}
        const submissionId = String(body.submissionId || "")
        if (!ID.test(submissionId)) return NextResponse.json({ error: "بيانات غير صالحة" }, { status: 400 })

        const ref = adminDb.collection("submissions").doc(submissionId)
        const snap = await ref.get()
        if (!snap.exists) return NextResponse.json({ error: "التسليم مش موجود" }, { status: 404 })
        const sub = snap.data()!
        const found = await loadLesson(String(sub.course_id), String(sub.lesson_id))
        if (!found) return NextResponse.json({ error: "الامتحان مش موجود" }, { status: 404 })
        if (user.role !== "admin" && found.course.instructor_id !== user.uid) {
            return NextResponse.json({ error: "الامتحان ده مش بتاعك" }, { status: 403 })
        }

        const priv = await adminDb.doc(`courses/${sub.course_id}/private/exam_answers`).get()
        const key = ((priv.exists ? priv.data() : {}) || {})[String(sub.lesson_id)] || {}
        const answers = sub.answers || {}
        const scoresIn = body.scores && typeof body.scores === "object" ? body.scores : {}
        const notesIn = body.notes && typeof body.notes === "object" ? body.notes : {}

        let total = 0
        let earned = 0
        const grading_details: Record<string, number> = {}
        const grading_notes: Record<string, string> = {}
        for (const q of found.lesson.questions || []) {
            const pts = Number(q.points) || 1
            total += pts
            if (q.type === "essay") {
                const s = Math.max(0, Math.min(pts, Number(scoresIn[q.id]) || 0))
                grading_details[q.id] = s
                earned += s
                const n = String(notesIn[q.id] || "").trim().slice(0, 1000)
                if (n) grading_notes[q.id] = n
            } else {
                const correct = key[String(q.id)] ?? q.correctAnswer
                if (correct !== undefined && answers[q.id] === correct) earned += pts
            }
        }
        const score = total > 0 ? Math.round((earned / total) * 100) : 0
        const general = String(body.general || "").trim().slice(0, 1000)
        const byName = user.profile?.full_name || user.email || "المدرس"

        await ref.update({
            score,
            needs_grading: false,
            grading_details,
            grading_notes,
            grading_general_note: general || null,
            graded_at: new Date().toISOString(),
            graded_by: user.uid,
            graded_by_name: byName,
        })

        await logServerActivity(
            {
                action: "exam_graded",
                category: "course",
                title: "تصحيح امتحان",
                description: `${byName} صحّح امتحان ${sub.student_name || ""} — الدرجة ${score}%`,
                status: "success",
                user_id: user.uid,
                user_name: byName,
                user_role: user.role as any,
                target_user_id: sub.student_id,
                metadata: { submission_id: submissionId, score, course_id: sub.course_id, lesson_id: String(sub.lesson_id) },
            },
            request,
        )
        return NextResponse.json({ ok: true, score })
    } catch (error) {
        await logRouteFailure(request, { action: "exam_grade_failed", category: "course", title: "فشل التصحيح", description: "تعذر حفظ التصحيح", error, user })
        return NextResponse.json({ error: "حصل خطأ" }, { status: 500 })
    }
}
