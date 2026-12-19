import { NextResponse } from "next/server"
import { getActiveServerAuth, logRouteFailure } from "@/lib/server-auth"
import { adminDb } from "@/lib/firebase/admin"
import { checkRateLimitAsync } from "@/lib/rate-limiter"
import { logServerActivity } from "@/lib/server-activity-logger"
import { MAX_ATTEMPTS, allowedFrom, attemptRef, retakeRef, type RetakeGrant } from "@/lib/exam-attempts"

const ID = /^[\w-]{1,80}$/

/**
 * POST /api/instructor/exams/retake { studentId, courseId, lessonId, reason }
 * The course instructor (or admin) grants one more attempt. Old submissions are kept;
 * the next one is stored as a new attempt marked as granted by the instructor.
 */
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
        const why = String(reason || "").trim().slice(0, 300)
        if (why.length < 3) return NextResponse.json({ error: "اكتب السبب (مثلاً: ظرف صحي، النت فصل)" }, { status: 400 })

        const course = await adminDb.collection("courses").doc(courseId).get()
        if (!course.exists) return NextResponse.json({ error: "الكورس مش موجود" }, { status: 404 })
        if (user.role !== "admin" && course.data()?.instructor_id !== user.uid) {
            return NextResponse.json({ error: "الكورس ده مش بتاعك" }, { status: 403 })
        }

        const subs = await adminDb.collection("submissions").where("student_id", "==", studentId).where("course_id", "==", courseId).where("lesson_id", "==", lessonId).get()
        const used = subs.size
        if (used === 0) return NextResponse.json({ error: "الطالب لسه ممتحنش الامتحان ده" }, { status: 400 })
        const running = await attemptRef(studentId, lessonId).get()
        if (running.exists && running.data()?.status === "in_progress") {
            return NextResponse.json({ error: "الطالب بيمتحن دلوقتي" }, { status: 409 })
        }

        const byName = user.profile?.full_name || user.email || "المدرس"
        const result = await adminDb.runTransaction(async (t) => {
            const ref = retakeRef(studentId, lessonId)
            const snap = await t.get(ref)
            const grants = ((snap.exists ? snap.data()?.grants : null) || []) as RetakeGrant[]
            const allowed = allowedFrom({ grants })
            if (used < allowed) return "PENDING" as const
            if (allowed >= MAX_ATTEMPTS) return "MAX" as const
            const g: RetakeGrant = { by: user.uid, by_name: byName, reason: why, at: Date.now() }
            t.set(ref, { student_id: studentId, course_id: courseId, lesson_id: lessonId, grants: [...grants, g], updated_at: Date.now() }, { merge: true })
            return used + 1
        })
        if (result === "PENDING") return NextResponse.json({ error: "الطالب معاه محاولة متاحة لسه مستخدمهاش" }, { status: 409 })
        if (result === "MAX") return NextResponse.json({ error: `وصل للحد الأقصى (${MAX_ATTEMPTS} محاولات)` }, { status: 400 })

        const student = await adminDb.collection("profiles").doc(studentId).get()
        await logServerActivity(
            {
                action: "exam_retake_granted",
                category: "course",
                title: "السماح بإعادة امتحان",
                description: `${byName} سمح للطالب ${student.data()?.full_name || studentId} بمحاولة رقم ${result} في "${course.data()?.title || courseId}" — السبب: ${why}`,
                status: "success",
                user_id: user.uid,
                user_name: byName,
                user_role: user.role as any,
                target_user_id: studentId,
                metadata: { course_id: courseId, lesson_id: lessonId, attempt: result, reason: why },
            },
            request,
        )
        return NextResponse.json({ ok: true, attempt: result })
    } catch (error) {
        await logRouteFailure(request, { action: "exam_retake_failed", category: "course", title: "فشل السماح بالإعادة", description: "تعذر السماح بإعادة الامتحان", error, user })
        return NextResponse.json({ error: "حصل خطأ" }, { status: 500 })
    }
}
