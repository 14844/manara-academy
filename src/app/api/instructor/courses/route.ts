import { NextResponse } from "next/server"
import { adminDb } from "@/lib/firebase/admin"
import { logRouteFailure } from "@/lib/server-auth"
import { checkRateLimitAsync } from "@/lib/rate-limiter"
import { getTeacherAuth } from "@/lib/teacher-auth"
import { logTeacher } from "@/lib/teacher-log"

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status })
const text = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max)

/** POST → a new course owned by the teacher, always waiting for the platform's review. The teacher or his content team. */
export async function POST(request: Request) {
    const user = await getTeacherAuth(request, "content", { admin: true })
    if (!user) return bad("غير مصرح", 403)
    if (!(await checkRateLimitAsync(`course_new_${user.actor.uid}`, 10, 600)).success) return bad("طلبات كتير، استنى شوية", 429)
    try {
        const b = (await request.json().catch(() => ({}))) || {}
        const title = text(b.title, 200)
        const description = text(b.description, 5000)
        const price = Number(b.price)
        const duration = Number(b.duration)
        const thumbnail = text(b.thumbnail_url, 1000)
        if (title.length < 5 || description.length < 20) return bad("كمّل عنوان الكورس ووصفه")
        if (!text(b.category, 100) || !text(b.grade_level, 100)) return bad("اختار المادة والصف")
        if (!Number.isFinite(price) || price < 0 || price > 100000) return bad("السعر غير صالح")
        if (thumbnail && !/^(\/|https:\/\/)/.test(thumbnail)) return bad("صورة الكورس غير صالحة")

        const ref = adminDb.collection("courses").doc()
        const now = new Date().toISOString()
        await ref.set({
            id: ref.id,
            instructor_id: user.uid,
            instructor_name: user.profile?.full_name || "مدرس",
            title,
            description,
            category: text(b.category, 100),
            grade_level: text(b.grade_level, 100),
            price,
            duration: Number.isFinite(duration) && duration >= 0 ? duration : 0,
            thumbnail_url: thumbnail,
            status: "pending",
            students_count: 0,
            modules: [],
            created_at: now,
            updated_at: now,
        })
        await logTeacher(user, { dept: "content", action: "course_created", title: "كورس جديد", description: `"${title}" بسعر ${price} ج.م، مستني مراجعة المنصة`, target_id: ref.id, target_name: title }, request)
        return NextResponse.json({ id: ref.id })
    } catch (error) {
        await logRouteFailure(request, { action: "course_create_failed", category: "course", title: "فشل إنشاء كورس", description: "تعذر إنشاء الكورس", error, user: user.real })
        return bad("حصل خطأ، جرّب تاني", 500)
    }
}