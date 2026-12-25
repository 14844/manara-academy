import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase/admin";
import { getActiveServerAuth } from "@/lib/server-auth";
import { logServerActivity } from "@/lib/server-activity-logger";
import { checkRateLimitAsync } from "@/lib/rate-limiter";
import { HEARD_FROM, RATING_BACKOFF_DAYS, RATING_FROM_VISIT, STUDENT_RANGES, VISIT_GAP_MS } from "@/lib/instructor-onboarding";

/**
 * Teacher onboarding state (server-only doc instructor_meta/{uid}):
 *  - visits: counts returns to the dashboard (≥ 6h apart) → rating prompt from the 3rd visit
 *  - tour_seen_at: the welcome guide was shown once after activation (always reachable at /instructor/guide)
 *  - rating / rating_dismissals / rating_next_at: "later" pushes the next ask out 7 → 14 → 30 → 45 → 60 days
 */
const meta = (uid: string) => adminDb.collection("instructor_meta").doc(uid);
const pick = (v: unknown, list: readonly { id: string }[]) => (typeof v === "string" && list.some((x) => x.id === v) ? v : null);

async function teacher(request: Request) {
    const user = await getActiveServerAuth(request);
    return user && user.role === "instructor" ? user : null;
}

export async function GET(request: Request) {
    const user = await teacher(request);
    if (!user) return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
    const now = Date.now();
    const [snap, priv] = await Promise.all([meta(user.uid).get(), adminDb.collection("profiles_private").doc(user.uid).get()]);
    const m = snap.data() || {};
    const newVisit = !m.last_seen || now - m.last_seen >= VISIT_GAP_MS;
    const visits = (m.visits || 0) + (newVisit ? 1 : 0);
    await meta(user.uid).set({ visits, last_seen: now, ...(m.first_seen ? {} : { first_seen: now }) }, { merge: true });

    const p = priv.data() || {};
    return NextResponse.json({
        showTour: !m.tour_seen_at,
        needsInfo: !p.students_range || !p.heard_from,
        askRating: !m.rating && visits >= RATING_FROM_VISIT && now >= (m.rating_next_at || 0) && newVisit,
    });
}

export async function POST(request: Request) {
    const user = await teacher(request);
    if (!user) return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
    if (!(await checkRateLimitAsync(`onb_${user.uid}`, 20, 60)).success) return NextResponse.json({ error: "استنى دقيقة" }, { status: 429 });
    const body = await request.json().catch(() => ({}));
    const now = Date.now();
    const name = user.profile?.full_name || user.email || "مدرس";

    if (body?.action === "tour_seen") {
        await meta(user.uid).set({ tour_seen_at: now }, { merge: true });
        return NextResponse.json({ ok: true });
    }

    if (body?.action === "info") {
        const students_range = pick(body.studentsRange, STUDENT_RANGES);
        const heard_from = pick(body.heardFrom, HEARD_FROM);
        if (!students_range || !heard_from) return NextResponse.json({ error: "اختار الإجابتين" }, { status: 400 });
        await adminDb.collection("profiles_private").doc(user.uid).set({ students_range, heard_from, updated_at: new Date().toISOString() }, { merge: true });
        return NextResponse.json({ ok: true });
    }

    if (body?.action === "rating_later") {
        const snap = await meta(user.uid).get();
        const n = (snap.data()?.rating_dismissals || 0) + 1;
        const days = RATING_BACKOFF_DAYS[Math.min(n - 1, RATING_BACKOFF_DAYS.length - 1)];
        await meta(user.uid).set({ rating_dismissals: n, rating_next_at: now + days * 86400000 }, { merge: true });
        return NextResponse.json({ ok: true });
    }

    if (body?.action === "rating") {
        const stars = Math.round(Number(body.stars));
        if (!(stars >= 1 && stars <= 5)) return NextResponse.json({ error: "اختار عدد النجوم" }, { status: 400 });
        const text = String(body.text || "").replace(/[<>]/g, "").trim().slice(0, 1000);
        await meta(user.uid).set({ rating: { stars, text, at: now } }, { merge: true });
        await logServerActivity(
            {
                action: "instructor_rating",
                category: "client",
                title: `تقييم مدرس: ${"★".repeat(stars)}`,
                description: `${name} قيّم المنصة ${stars}/5${text ? ` — ${text.slice(0, 200)}` : ""}`,
                status: "success",
                user_id: user.uid,
                user_name: name,
                user_role: "instructor",
                metadata: { stars },
            },
            request,
        );
        return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: "إجراء غير معروف" }, { status: 400 });
}
