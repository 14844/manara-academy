import { NextResponse } from "next/server"
import { adminDb } from "@/lib/firebase/admin"
import { logRouteFailure } from "@/lib/server-auth"
import { loadContent, withContent } from "@/lib/course-content"
import { getTeacherAuth, hasDepartment, type TeacherNeed, type TeacherUser } from "@/lib/teacher-auth"

export const dynamic = "force-dynamic"

/** Rows of ONE teacher (the signed-in teacher, or the teacher the member works for). Which department may read which set. */
const NEED: Record<string, TeacherNeed> = {
    courses: "any",
    enrollments: ["students", "grading", "finance", "content"],
    submissions: ["students", "grading"],
    withdrawals: "finance",
    wallet: "finance",
    coupons: "finance",
}
const ID = /^[\w-]{1,128}$/

/** Firestore Timestamps → ISO text, at any depth. */
function plain(v: any): any {
    if (v && typeof v.toDate === "function") return v.toDate().toISOString()
    if (Array.isArray(v)) return v.map(plain)
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]))
    return v
}

const BASE = ["id", "course_id", "course_title", "instructor_id", "status", "enrolled_at", "created_at"]
const FOLLOW = ["student_id", "student_name", "student_unique_id", "updated_at", "last_accessed", "progress", "completed_lessons", "hold", "suspended_at"]
const CONTACT = ["student_email", "student_phone"]

/** A member gets only the enrollment fields his departments work with; money fields are for finance alone. */
function enrollmentRow(user: TeacherUser, row: any) {
    if (!user.departments) return row
    if (hasDepartment(user, "finance")) {
        if (hasDepartment(user, ["students", "grading"])) return row
        return Object.fromEntries(Object.entries(row).filter(([k]) => !CONTACT.includes(k)))
    }
    const keep = [...BASE, ...(hasDepartment(user, ["students", "grading"]) ? [...FOLLOW, ...CONTACT] : [])]
    return Object.fromEntries(Object.entries(row).filter(([k]) => keep.includes(k)))
}

/** GET /api/instructor/data?set=courses|enrollments|submissions|withdrawals|wallet|coupons[&student=][&pending=1] → { rows } */
export async function GET(request: Request) {
    const q = new URL(request.url).searchParams
    const set = q.get("set") || ""
    const need = Object.prototype.hasOwnProperty.call(NEED, set) ? NEED[set] : null
    if (!need) return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 })
    const user = await getTeacherAuth(request, need, { admin: true })
    if (!user) return NextResponse.json({ error: "غير مصرح" }, { status: 403 })
    const student = q.get("student")
    if (student && !ID.test(student)) return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 })

    try {
        if (set === "wallet") {
            const d = (await adminDb.doc(`profiles_private/${user.uid}`).get()).data() || {}
            // where the money goes is the teacher's business only
            return NextResponse.json({ rows: [{ balance: Number(d.wallet_balance) || 0, payout_method: user.departments ? null : d.payout_method || null }] })
        }
        let ref: FirebaseFirestore.Query = adminDb.collection(set === "withdrawals" ? "withdrawal_requests" : set).where("instructor_id", "==", user.uid)
        if (student && (set === "enrollments" || set === "submissions")) ref = ref.where("student_id", "==", student)
        if (set === "submissions" && q.get("pending") === "1") ref = ref.where("needs_grading", "==", true)
        let rows = (await ref.get()).docs.map((d) => plain({ ...d.data(), id: d.id }))
        // the grading pages show the exam questions
        if (set === "courses" && hasDepartment(user, ["content", "students", "grading"])) rows = await Promise.all(rows.map(async (x) => withContent(x, plain(await loadContent(x.id)))))
        if (set === "enrollments") rows = rows.map((x) => enrollmentRow(user, x))
        if (set === "withdrawals" && user.departments) rows = rows.map((x) => ({ ...x, payout: x.payout?.method ? { method: x.payout.method } : null }))
        return NextResponse.json({ rows })
    } catch (error) {
        await logRouteFailure(request, { action: "instructor_data_failed", category: "course", title: "فشل تحميل بيانات المدرس", description: `تعذر تحميل (${set})`, error, user: user.real })
        return NextResponse.json({ error: "البيانات ما حمّلتش، جرّب تاني" }, { status: 500 })
    }
}