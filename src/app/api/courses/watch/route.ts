import { NextResponse } from "next/server"
import { adminDb } from "@/lib/firebase/admin"
import { getActiveServerAuth, logRouteFailure } from "@/lib/server-auth"
import { checkRateLimitAsync } from "@/lib/rate-limiter"
import { courseLessons } from "@/lib/course-progress"
import { cleanReport, mergeWatch, type WatchDoc } from "@/lib/watch"

const ID = /^[\w-]{1,80}$/
const ref = (uid: string, lessonId: string) => adminDb.collection("video_watch").doc(`${uid}_${lessonId}`)

/** Only a student with an active enrollment is tracked; a teacher or staff preview never is. */
async function enrollment(uid: string, courseId: string) {
    const snap = await adminDb.collection("enrollments").doc(`${uid}_${courseId}`).get()
    return snap.exists && snap.data()?.status === "active" ? snap.data()! : null
}

/** GET ?courseId&lessonId → { track, position }: where to continue from. */
export async function GET(request: Request) {
    const user = await getActiveServerAuth(request)
    if (!user) return NextResponse.json({ error: "غير مصرح" }, { status: 401 })
    const q = new URL(request.url).searchParams
    const courseId = q.get("courseId") || ""
    const lessonId = q.get("lessonId") || ""
    if (!ID.test(courseId) || !ID.test(lessonId)) return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 })
    try {
        if (!(await enrollment(user.uid, courseId))) return NextResponse.json({ track: false, position: 0 })
        const d = (await ref(user.uid, lessonId).get()).data() as WatchDoc | undefined
        const mine = d && d.course_id === courseId ? d : null
        // finished videos start from the beginning
        return NextResponse.json({ track: true, position: mine && mine.position < mine.duration * 0.95 ? mine.position : 0 })
    } catch (error) {
        await logRouteFailure(request, { action: "watch_read_failed", category: "course", title: "فشل قراءة مكان الفيديو", description: "تعذر تحميل مكان وقوف الطالب في الفيديو", error, user })
        return NextResponse.json({ track: true, position: 0 })
    }
}

/** POST { courseId, lessonId, duration, position, slots, played }: see lib/watch.ts for how a report is checked. */
export async function POST(request: Request) {
    const user = await getActiveServerAuth(request)
    if (!user) return NextResponse.json({ error: "غير مصرح" }, { status: 401 })
    try {
        if (!(await checkRateLimitAsync(`watch_${user.uid}`, 20, 60)).success) return NextResponse.json({ error: "طلبات كتير" }, { status: 429 })
        const body = await request.json().catch(() => null)
        const courseId = String(body?.courseId || "")
        const lessonId = String(body?.lessonId || "")
        const report = cleanReport(body)
        if (!ID.test(courseId) || !ID.test(lessonId) || !report) return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 })
        const enr = await enrollment(user.uid, courseId)
        if (!enr) return NextResponse.json({ error: "غير مصرح" }, { status: 403 })

        const r = ref(user.uid, lessonId)
        if (!(await r.get()).exists) {
            const course = (await adminDb.doc(`courses/${courseId}`).get()).data()
            if (!courseLessons(course).some((l) => String(l.id) === lessonId)) return NextResponse.json({ error: "الدرس مش موجود" }, { status: 404 })
        }
        const percent = await adminDb.runTransaction(async (t) => {
            const prev = (await t.get(r)).data() as WatchDoc | undefined
            if (prev && prev.course_id !== courseId) return null
            const next = mergeWatch(prev || null, report, Date.now())
            t.set(r, { student_id: user.uid, course_id: courseId, lesson_id: lessonId, instructor_id: enr.instructor_id || "", ...next })
            return next.percent
        })
        if (percent === null) return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 })
        return NextResponse.json({ percent })
    } catch (error) {
        await logRouteFailure(request, { action: "watch_save_failed", category: "course", title: "فشل حفظ المشاهدة", description: "تعذر حفظ نسبة مشاهدة الفيديو", error, user })
        return NextResponse.json({ error: "حصل خطأ" }, { status: 500 })
    }
}
