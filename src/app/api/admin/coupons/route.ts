import { NextResponse } from "next/server"
import { adminDb } from "@/lib/firebase/admin"
import { logActor, logRouteFailure, requirePermission } from "@/lib/server-auth"
import { logServerActivity } from "@/lib/server-activity-logger"
import { checkRateLimitAsync } from "@/lib/rate-limiter"
import { PLAN_LIST } from "@/lib/plans"
import { couponSourceOf } from "@/lib/sales"

const ID = /^[\w-]{1,128}$/
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status })
/** Above this discount the platform can pay the teacher more than the student paid. */
const SAFE_PERCENT = Math.min(...PLAN_LIST.map((p) => p.commissionRate)) * 100

/**
 * POST { action: "create", code, percent, maxUses, courseId } | { action: "on" | "off" | "delete", id }
 * Platform coupons (coupons.manage). The only way to write them: the database rules refuse the browser.
 * A coupon that can lose the platform money works only after the admin switches it on himself.
 */
export async function POST(request: Request) {
    const user = await requirePermission(request, "coupons.manage")
    if (!user) return bad("غير مصرح", 403)
    if (!(await checkRateLimitAsync(`admin_coupons_${user.uid}`, 30, 60)).success) return bad("طلبات كتير، استنى دقيقة", 429)
    const isAdmin = user.role === "admin"
    const log = (action: string, title: string, description: string, metadata: Record<string, any>) =>
        logServerActivity({ action, category: "financial", title, description, status: "success", ...logActor(user), metadata }, request)

    try {
        const b = (await request.json().catch(() => ({}))) || {}
        const col = adminDb.collection("coupons")

        if (b.action === "create") {
            const code = String(b.code || "").trim().toUpperCase()
            const percent = Number(b.percent)
            const maxUses = Math.floor(Number(b.maxUses)) || 100
            const courseId = String(b.courseId || "")
            if (!/^[A-Z0-9\u0600-\u06FF_-]{3,30}$/.test(code)) return bad("الكود لازم يكون من 3 لـ 30 حرف أو رقم من غير مسافات")
            if (!Number.isFinite(percent) || percent < 1 || percent > 100) return bad("النسبة لازم تكون بين 1 و 100")
            if (maxUses < 1 || maxUses > 100000) return bad("عدد الاستخدامات غير صالح")
            if (!ID.test(courseId)) return bad("اختار الكورس")
            const course = courseId === "all" ? null : (await adminDb.collection("courses").doc(courseId).get()).data()
            if (courseId !== "all" && !course) return bad("الكورس غير موجود", 404)

            const needsAdmin = !isAdmin && percent > SAFE_PERCENT
            const coupon = {
                code,
                discount_percent: percent,
                max_uses: maxUses,
                course_id: courseId,
                course_title: course ? course.title || "" : "كافة الكورسات",
                active: !needsAdmin,
                needs_admin: needsAdmin,
                usage_count: 0,
                created_by: user.uid,
                created_at: new Date().toISOString(),
            }
            const ref = col.doc()
            const free = await adminDb.runTransaction(async (tx) => {
                if (!(await tx.get(col.where("code", "==", code).limit(1))).empty) return false
                tx.create(ref, coupon)
                return true
            })
            if (!free) return bad("الكود ده مستخدم قبل كده", 409)
            await log("platform_coupon_created", "كوبون منصة جديد", `الكود ${code} بخصم ${percent}% على "${coupon.course_title}"، أقصى استخدام ${maxUses}${needsAdmin ? " (متوقف لحد ما صاحب المنصة يشغّله)" : ""}`, { coupon_id: ref.id, code, percent, max_uses: maxUses, course_id: courseId })
            return NextResponse.json({ coupon: { id: ref.id, ...coupon } })
        }

        if (!["on", "off", "delete"].includes(b.action) || !ID.test(String(b.id || ""))) return bad("طلب غير صالح")
        const ref = col.doc(b.id)
        const coupon = (await ref.get()).data()
        // a teacher's own coupon is the teacher's business; only the admin may step in
        if (!coupon || (!isAdmin && couponSourceOf(coupon) !== "platform")) return bad("الكوبون مش موجود", 404)
        if (b.action === "on" && !isAdmin && Number(coupon.discount_percent) > SAFE_PERCENT) {
            return bad("الكوبون ده ممكن يخسّر المنصة، فصاحب المنصة بس اللي يشغّله", 403)
        }
        if (b.action === "delete") await ref.delete()
        else await ref.update({ active: b.action === "on", ...(b.action === "on" ? { needs_admin: false } : {}) })
        const title = b.action === "delete" ? "حذف كوبون" : b.action === "on" ? "تشغيل كوبون" : "إيقاف كوبون"
        await log(`platform_coupon_${b.action}`, title, `الكود ${coupon.code} (${coupon.discount_percent}% على "${coupon.course_title || ""}")، اتستخدم ${coupon.usage_count || 0} مرة`, { coupon_id: b.id, code: coupon.code, percent: coupon.discount_percent })
        return NextResponse.json({ ok: true })
    } catch (error) {
        await logRouteFailure(request, { action: "platform_coupon_failed", category: "financial", title: "فشل تعديل كوبون", description: "تعذر حفظ كوبون المنصة", error, user })
        return bad("حصل خطأ، جرّب تاني", 500)
    }
}
