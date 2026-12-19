import { NextResponse } from "next/server";
import { FieldPath } from "firebase-admin/firestore";
import { checkRateLimitAsync, getClientIp } from "@/lib/rate-limiter";
import { getServerAuth } from "@/lib/server-auth";
import { addEvent, chatKey, chats, publicChat } from "@/lib/support-tickets";

/**
 * POST /api/support/chat { session_id, action? } — the widget restores its conversation (after refresh / reopening)
 * and polls for support replies. The random session id is the visitor's key to their own chat.
 *
 * A signed-in student keeps seeing their last complaint chat (open or closed) on any device until they press
 * "ابدأ محادثة جديدة" (action: "dismiss"), so a closed ticket's answer never just disappears.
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
    let key = chatKey(user?.uid, sid);

    if (body?.action === "dismiss") {
        const ref = chats().doc(key);
        if ((await ref.get()).exists) await ref.set({ dismissed: true, dismissed_at: Date.now() }, { merge: true });
        return NextResponse.json({ ok: true });
    }

    let d: any = (await chats().doc(key).get()).data();
    let adoptSid: string | null = null;

    // nothing worth showing on this device → bring back the student's latest complaint chat from any device
    if (user?.uid && (!d || d.dismissed || (d.state === "bot" && !(d.messages || []).length))) {
        const prefix = `u_${user.uid}_`;
        const snap = await chats().orderBy(FieldPath.documentId()).startAt(prefix).endAt(prefix + "\uf8ff").limit(100).get();
        const best = snap.docs
            .map((x) => ({ id: x.id, ...(x.data() as any) }))
            .filter((x) => x.id !== key && !x.dismissed && (x.state === "ticket" || x.state === "closed"))
            .sort((a, b) => (b.updated_at || 0) - (a.updated_at || 0))[0];
        if (best) {
            key = best.id;
            d = best;
            adoptSid = best.id.slice(prefix.length);
        }
    }
    if (!d) return NextResponse.json({ chat: null });
    // the student started a new chat elsewhere → this device starts fresh too
    if (d.dismissed) return NextResponse.json({ chat: null, reset: true });

    // First time the customer sees the closing message → record it on the ticket timeline
    if (d.state === "closed" && d.ticket_id && !d.customer_saw_close) {
        await chats().doc(key).set({ customer_saw_close: Date.now() }, { merge: true });
        await addEvent(d.ticket_id, { type: "notified", text: "العميل شاف رسالة قفل الشكوى", by_name: d.intake?.name });
    }
    return NextResponse.json({ chat: publicChat(d), sid: adoptSid });
}
