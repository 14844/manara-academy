import { NextResponse } from "next/server";
import { checkRateLimitAsync, getClientIp } from "@/lib/rate-limiter";
import { getServerAuth } from "@/lib/server-auth";
import { addEvent, chatKey, chats, publicChat } from "@/lib/support-tickets";

/**
 * POST /api/support/chat { session_id } — the widget restores its conversation (after refresh / reopening)
 * and polls for support replies. The random session id is the visitor's key to their own chat.
 */
export async function POST(request: Request) {
    const ip = getClientIp(request);
    if (!(await checkRateLimitAsync(`chat_sync_${ip}`, 40, 60)).success) {
        return NextResponse.json({ error: "busy" }, { status: 429 });
    }
    const body = await request.json().catch(() => ({}));
    const sid = typeof body?.session_id === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(body.session_id) ? body.session_id : null;
    if (!sid) return NextResponse.json({ chat: null });
    const user = await getServerAuth(request).catch(() => null);
    const ref = chats().doc(chatKey(user?.uid, sid));
    const d = (await ref.get()).data();
    if (!d) return NextResponse.json({ chat: null });

    // First time the customer sees the closing message → record it on the ticket timeline
    if (d.state === "closed" && d.ticket_id && !d.customer_saw_close) {
        await ref.set({ customer_saw_close: Date.now() }, { merge: true });
        await addEvent(d.ticket_id, { type: "notified", text: "العميل شاف رسالة قفل الشكوى", by_name: d.intake?.name });
    }
    return NextResponse.json({ chat: publicChat(d) });
}
