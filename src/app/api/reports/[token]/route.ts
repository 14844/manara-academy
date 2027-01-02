import { NextResponse } from "next/server"
import { adminDb } from "@/lib/firebase/admin"
import { checkRateLimitAsync, getClientIp } from "@/lib/rate-limiter"
import { buildParentReport, isFollowable } from "@/lib/parent-report"

export const dynamic = "force-dynamic"

const HEADERS = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" }
const reply = (body: any, status = 200) => NextResponse.json(body, { status, headers: HEADERS })

/**
 * GET /api/reports/{token} — the live page behind a parent's permanent link (no account needed).
 * Shows one student with ONE teacher only, and display fields only: no ids, phones, emails or answers.
 * Stops working when the teacher changes the link or removes the student.
 */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
    try {
        const { token } = await params
        if (!/^[a-f0-9]{64}$/.test(token || "")) return reply({ error: "اللينك مش صحيح" }, 404)
        if (!(await checkRateLimitAsync(`parent_report_${getClientIp(request)}`, 30, 60)).success) {
            return reply({ error: "طلبات كتير، استنى دقيقة" }, 429)
        }

        const linkSnap = await adminDb.collection("parent_links").where("token", "==", token).limit(1).get()
        const link = linkSnap.docs[0]?.data()
        if (!link) return reply({ error: "اللينك مش صحيح" }, 404)

        const mine = (name: string) => adminDb.collection(name).where("instructor_id", "==", link.instructor_id).where("student_id", "==", link.student_id).get()
        const [enrSnap, subSnap, student, teacher] = await Promise.all([
            mine("enrollments"),
            mine("submissions"),
            adminDb.doc(`profiles/${link.student_id}`).get(),
            adminDb.doc(`profiles/${link.instructor_id}`).get(),
        ])
        const enrollments = enrSnap.docs.map((d) => d.data()).filter((e) => e.course_id && isFollowable(e))
        if (enrollments.length === 0) return reply({ error: "المتابعة متوقفة" }, 404)

        const courseDocs = await adminDb.getAll(...[...new Set(enrollments.map((e) => String(e.course_id)))].map((id) => adminDb.doc(`courses/${id}`)))
        const courses = new Map(courseDocs.filter((c) => c.exists).map((c) => [c.id, c.data()]))

        return reply({
            student_name: student.data()?.full_name || enrollments[0].student_name || "الطالب",
            instructor_name: teacher.data()?.full_name || "المدرس",
            note: link.note || "",
            ...buildParentReport(enrollments, courses, subSnap.docs.map((d) => d.data())),
        })
    } catch (error) {
        console.error("Parent report error:", error)
        return reply({ error: "حصل خطأ" }, 500)
    }
}
