import { randomBytes } from "crypto"
import { NextResponse } from "next/server"
import { adminDb } from "@/lib/firebase/admin"
import { logRouteFailure } from "@/lib/server-auth"
import { getTeacherAuth } from "@/lib/teacher-auth"
import { logTeacher } from "@/lib/teacher-log"
import { checkRateLimitAsync } from "@/lib/rate-limiter"
import { instructorHasAccess } from "@/lib/plan-access"
import { buildParentReport, isFollowable, weeklySummary } from "@/lib/parent-report"

export const dynamic = "force-dynamic"

/**
 * Parent follow-up links: one permanent link per (teacher, student), stored in parent_links
 * (server-only collection, closed by the default-deny rule). The page behind it is always live.
 */
const ID = /^[\w-]{1,128}$/
const newToken = () => randomBytes(32).toString("hex")
const linkRef = (instructorId: string, studentId: string) => adminDb.collection("parent_links").doc(`${instructorId}_${studentId}`)
const view = (d: any) => ({ token: d.token as string, sent_at: d.sent_at || null, note: d.note || "" })

async function guard(request: Request) {
    const user = await getTeacherAuth(request, "grading")
    if (!user) return { error: NextResponse.json({ error: "غير مصرح" }, { status: 403 }) }
    if (!(await checkRateLimitAsync(`parent_links_${user.actor.uid}`, 120, 60)).success) {
        return { error: NextResponse.json({ error: "طلبات كتير، استنى دقيقة" }, { status: 429 }) }
    }
    return { user }
}

/** POST { courseId } → the link of every current student of that course (created the first time). */
export async function POST(request: Request) {
    const { user, error } = await guard(request)
    if (!user) return error
    try {
        const { courseId } = (await request.json().catch(() => ({}))) || {}
        if (typeof courseId !== "string" || !ID.test(courseId)) return NextResponse.json({ error: "بيانات غير صالحة" }, { status: 400 })
        const courseSnap = await adminDb.collection("courses").doc(courseId).get()
        if (!courseSnap.exists || courseSnap.data()?.instructor_id !== user.uid) {
            return NextResponse.json({ error: "الكورس ده مش بتاعك" }, { status: 403 })
        }

        const [enrSnap, weeklyAllowed] = await Promise.all([
            adminDb.collection("enrollments").where("course_id", "==", courseId).get(),
            instructorHasAccess(user.uid, "autoParentReports"),
        ])
        const enrollments = enrSnap.docs.map((d) => d.data()).filter((e) => e.student_id && isFollowable(e))
        const studentIds = [...new Set(enrollments.map((e) => String(e.student_id)))]
        if (studentIds.length === 0) return NextResponse.json({ weeklyAllowed, links: {} })

        const refs = studentIds.map((id) => linkRef(user.uid, id))
        let snaps = await adminDb.getAll(...refs)
        const missing = snaps.filter((s) => !s.exists)
        if (missing.length > 0) {
            const now = new Date().toISOString()
            // create() never overwrites: if another tab made the link first, its token wins
            await Promise.all(
                missing.map((s) =>
                    s.ref
                        .create({ token: newToken(), instructor_id: user.uid, student_id: s.id.slice(user.uid.length + 1), note: "", sent_at: null, created_at: now })
                        .catch(() => {}),
                ),
            )
            snaps = await adminDb.getAll(...refs)
            if (snaps.some((s) => !s.exists)) throw new Error("parent link could not be created")
        }

        // weekly text (higher plan): this course only, from data already needed for the live page
        const weekly: Record<string, string> = {}
        if (weeklyAllowed) {
            const subs = (await adminDb.collection("submissions").where("course_id", "==", courseId).get()).docs.map((d) => d.data())
            const course = new Map([[courseId, courseSnap.data()]])
            for (const e of enrollments) {
                weekly[e.student_id] = weeklySummary(buildParentReport([e], course, subs.filter((s) => s.student_id === e.student_id)))
            }
        }

        const links: Record<string, any> = {}
        snaps.forEach((s, i) => s.exists && (links[studentIds[i]] = { ...view(s.data()), weekly: weekly[studentIds[i]] || null }))
        return NextResponse.json({ weeklyAllowed, links })
    } catch (error) {
        await logRouteFailure(request, { action: "parent_links_failed", category: "course", title: "فشل تجهيز لينكات أولياء الأمور", description: "تعذر تجهيز اللينكات", error, user: user.real })
        return NextResponse.json({ error: "حصل خطأ، جرّب تاني" }, { status: 500 })
    }
}

/** PATCH { studentId, action: "sent" | "note" | "rotate", note? } on one of the teacher's own links. */
export async function PATCH(request: Request) {
    const { user, error } = await guard(request)
    if (!user) return error
    try {
        const { studentId, action, note } = (await request.json().catch(() => ({}))) || {}
        if (typeof studentId !== "string" || !ID.test(studentId)) return NextResponse.json({ error: "بيانات غير صالحة" }, { status: 400 })
        const change =
            action === "sent" ? { sent_at: new Date().toISOString() }
            : action === "note" ? { note: String(note || "").trim().slice(0, 500) }
            // the old link stops working at once
            : action === "rotate" ? { token: newToken(), sent_at: null }
            : null
        if (!change) return NextResponse.json({ error: "إجراء غير معروف" }, { status: 400 })

        const ref = linkRef(user.uid, studentId)
        const snap = await ref.get()
        if (!snap.exists || snap.data()?.instructor_id !== user.uid) return NextResponse.json({ error: "اللينك مش موجود" }, { status: 404 })
        await ref.update(change)
        const name = (await adminDb.doc(`profiles/${studentId}`).get()).data()?.full_name || "طالب"
        const did = {
            sent: ["parent_link_sent", "إرسال تقرير لولي الأمر", `بعت لينك متابعة ${name} على واتساب`],
            note: ["parent_link_note", "ملاحظة لولي الأمر", note ? `كتب لولي أمر ${name}: ${String(note).trim().slice(0, 500)}` : `شال الملاحظة من صفحة ${name}`],
            rotate: ["parent_link_rotated", "تغيير لينك ولي الأمر", `غيّر لينك متابعة ${name} والقديم وقف`],
        }[action as "sent" | "note" | "rotate"]
        await logTeacher(user, { dept: "grading", action: did[0], title: did[1], description: did[2], target_id: studentId, target_name: name }, request)
        return NextResponse.json({ link: view({ ...snap.data(), ...change }) })
    } catch (error) {
        await logRouteFailure(request, { action: "parent_link_update_failed", category: "course", title: "فشل تعديل لينك ولي الأمر", description: "تعذر حفظ التعديل", error, user: user.real })
        return NextResponse.json({ error: "حصل خطأ، جرّب تاني" }, { status: 500 })
    }
}
