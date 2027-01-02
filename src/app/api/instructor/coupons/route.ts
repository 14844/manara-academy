import { NextResponse } from "next/server"
import { adminDb } from "@/lib/firebase/admin"
import { logRouteFailure } from "@/lib/server-auth"
import { checkRateLimitAsync } from "@/lib/rate-limiter"
import { instructorHasAccess } from "@/lib/plan-access"
import { getTeacherAuth } from "@/lib/teacher-auth"
import { logTeacher } from "@/lib/teacher-log"

const ID = /^[\w-]{1,128}$/
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status })

/** POST { action: "create", code, percent, maxUses, courseId } | { action: "on" | "off" | "delete", id } — the teacher or his finance team. */
export async function POST(request: Request) {
    const user = await getTeacherAuth(request, "finance")
    if (!user) return bad("غير مصرح", 403)
    if (!(await checkRateLimitAsync(`coupons_${user.actor.uid}`, 30, 60)).success) return bad("طلبات كتير، استنى دقيقة", 429)
    try {
        const b = (await request.json().catch(() => ({}))) || {}
        const col = adminDb.collection("coupons")

        if (b.action === "create" || b.action === "on") {
            if (!(await instructorHasAccess(user.uid, "coupons"))) return bad("الكوبونات مش متاحة في باقة المدرس", 403)
        }

        if (b.action === "create") {
            const code = String(b.code || "").trim().toUpperCase()
            const percent = Number(b.percent)
            const maxUses = Math.floor(Number(b.maxUses)) || 100
            if (!/^[A-Z0-9\u0600-\u06FF_-]{3,30}$/.test(code)) return bad("الكود لازم يكون من 3 لـ 30 حرف أو رقم من غير مسافات")
            if (!Number.isFinite(percent) || percent < 1 || percent > 100) return bad("النسبة لازم تكون بين 1 و 100")
            if (maxUses < 1 || maxUses > 100000) return bad("عدد الاستخدامات غير صالح")
            if (!ID.test(String(b.courseId || ""))) return bad("اختار الكورس")
            const course = (await adminDb.collection("courses").doc(b.courseId).get()).data()
            if (!course || course.instructor_id !== user.uid) return bad("الكورس ده مش بتاعكم", 403)

            const coupon = {
                code,
                discount_percent: percent,
                max_uses: maxUses,
                course_id: String(b.courseId),
                course_title: course.title || "",
                instructor_id: user.uid,
                active: true,
                usage_count: 0,
                created_at: new Date().toISOString(),
            }
            const ref = col.doc()
            const free = await adminDb.runTransaction(async (tx) => {
                if (!(await tx.get(col.where("code", "==", code).limit(1))).empty) return false
                tx.create(ref, coupon)
                return true
            })
            if (!free) return bad("الكود ده مستخدم قبل كده", 409)
            await logTeacher(user, { dept: "finance", action: "coupon_created", title: "كوبون جديد", description: `الكود ${code} بخصم ${percent}% على "${coupon.course_title}"، أقصى استخدام ${maxUses}`, target_id: ref.id, target_name: code }, request)
            return NextResponse.json({ coupon: { id: ref.id, ...coupon } })
        }

        if (!["on", "off", "delete"].includes(b.action) || !ID.test(String(b.id || ""))) return bad("طلب غير صالح")
        const ref = col.doc(b.id)
        const coupon = (await ref.get()).data()
        if (!coupon || coupon.instructor_id !== user.uid) return bad("الكوبون مش موجود", 404)
        if (b.action === "delete") await ref.delete()
        else await ref.update({ active: b.action === "on" })
        const title = b.action === "delete" ? "حذف كوبون" : b.action === "on" ? "تشغيل كوبون" : "إيقاف كوبون"
        await logTeacher(user, { dept: "finance", action: `coupon_${b.action}`, title, description: `الكود ${coupon.code} (${coupon.discount_percent}% على "${coupon.course_title || ""}")، اتستخدم ${coupon.usage_count || 0} مرة`, target_id: b.id, target_name: coupon.code }, request)
        return NextResponse.json({ ok: true })
    } catch (error) {
        await logRouteFailure(request, { action: "instructor_coupon_failed", category: "financial", title: "فشل تعديل كوبون", description: "تعذر حفظ الكوبون", error, user: user.real })
        return bad("حصل خطأ، جرّب تاني", 500)
    }
}