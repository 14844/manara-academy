import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase/admin";
import { getActiveServerAuth } from "@/lib/server-auth";
import { checkRateLimitAsync } from "@/lib/rate-limiter";
import { getEffectivePlan } from "@/lib/plans";
import { couponSourceOf } from "@/lib/sales";

/**
 * POST { courseId, code } -> { code, discount_percent }
 * Shows the student the price before he buys. It decides nothing: /api/courses/enroll checks the coupon again.
 * One answer for every refused code, so nobody can find out which codes exist.
 */
export async function POST(request: Request) {
    const user = await getActiveServerAuth(request);
    if (!user) return NextResponse.json({ error: "سجّل دخول الأول" }, { status: 401 });
    if (!(await checkRateLimitAsync(`coupon_check_${user.uid}`, 10, 60)).success) {
        return NextResponse.json({ error: "محاولات كتير، استنى دقيقة" }, { status: 429 });
    }
    const refuse = () => NextResponse.json({ error: "الكود غير صحيح أو مش متاح للكورس ده" }, { status: 400 });

    try {
        const body = await request.json().catch(() => ({}));
        const courseId = String(body?.courseId || "");
        const code = String(body?.code || "").trim().toUpperCase().slice(0, 64);
        if (!/^[\w-]{1,128}$/.test(courseId) || !code) return refuse();

        const [courseSnap, found] = await Promise.all([
            adminDb.collection("courses").doc(courseId).get(),
            adminDb.collection("coupons").where("code", "==", code).limit(10).get(),
        ]);
        const course = courseSnap.data();
        const c = course && found.docs.map((d) => d.data()).find((d) => couponSourceOf(d) === "platform" || d.instructor_id === course.instructor_id);
        if (!course || !c) return refuse();

        const maxUses = c.max_uses ?? c.usage_limit ?? null;
        const percent = Number(c.discount_percent);
        if (
            c.active === false || c.is_active === false ||
            (c.valid_until && new Date(c.valid_until) < new Date()) ||
            (maxUses !== null && (c.usage_count || 0) >= maxUses) ||
            (c.course_id && c.course_id !== "all" && c.course_id !== courseId) ||
            !(percent >= 0 && percent <= 100)
        ) return refuse();
        if (couponSourceOf(c) !== "platform") {
            const teacher = (await adminDb.collection("profiles_private").doc(String(course.instructor_id)).get()).data();
            if (getEffectivePlan(teacher || null).plan.access.coupons !== true) return refuse();
        }
        return NextResponse.json({ code, discount_percent: percent });
    } catch (error) {
        console.error("coupon check failed:", error);
        return NextResponse.json({ error: "حصل خطأ، جرّب تاني" }, { status: 500 });
    }
}