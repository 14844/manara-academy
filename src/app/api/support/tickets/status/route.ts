import { NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { checkRateLimitAsync, getClientIp } from "@/lib/rate-limiter";
import { getServerAuth } from "@/lib/server-auth";
import { addEvent, closedMessage, tickets } from "@/lib/support-tickets";

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * POST /api/support/tickets/status { tickets: [{ id, token }] }
 * Returns the visitor's tickets; closed ones not yet announced come back with `notify` and are marked notified.
 * Logged-in users also get their own closed tickets from any device.
 */
export async function POST(request: Request) {
    const ip = getClientIp(request);
    if (!(await checkRateLimitAsync(`ticket_status_${ip}`, 60, 60 * 60)).success) {
        return NextResponse.json({ tickets: [] });
    }
    try {
        const body = await request.json().catch(() => ({}));
        const list: { id: string; token: string }[] = Array.isArray(body?.tickets) ? body.tickets.slice(0, 10) : [];
        const user = await getServerAuth(request).catch(() => null);

        const docs = new Map<string, FirebaseFirestore.DocumentSnapshot>();
        for (const t of list) {
            if (typeof t?.id !== "string" || !/^[A-Za-z0-9]{10,40}$/.test(t.id) || typeof t?.token !== "string") continue;
            const s = await tickets().doc(t.id).get();
            if (s.exists && same(String(s.data()?.access_token || ""), t.token)) docs.set(s.id, s);
        }
        if (user) {
            const mine = await tickets().where("user_id", "==", user.uid).where("status", "==", "closed").where("user_notified", "==", false).limit(10).get();
            mine.docs.forEach((d) => docs.set(d.id, d));
        }

        const out = [];
        for (const s of docs.values()) {
            const d = s.data()!;
            const notify = d.status === "closed" && !d.user_notified;
            if (notify) {
                await s.ref.update({ user_notified: true, notified_at: Date.now() });
                await addEvent(s.id, { type: "notified", text: "الآلي بلّغ العميل إن الشكوى اتحلت", by_name: "الآلي" });
            }
            out.push({ id: s.id, number: d.number, status: d.status, notify, message: notify ? closedMessage(d.number, d.resolution_public) : null });
        }
        return NextResponse.json({ tickets: out });
    } catch (e) {
        console.error("ticket status error:", e);
        return NextResponse.json({ tickets: [] });
    }
}
