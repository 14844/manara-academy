import { NextResponse } from "next/server";
import { checkRateLimitAsync, getClientIp } from "@/lib/rate-limiter";
import { getSupportAuth } from "@/lib/server-auth";
import { parseIntake } from "@/lib/ticket-categories";
import { chatKey, chats, createTicket, publicChat } from "@/lib/support-tickets";

/** POST /api/support/tickets { session_id, intake } — the visitor asks to send the chat to the support team. */
export async function POST(request: Request) {
    const ip = getClientIp(request);
    if (!(await checkRateLimitAsync(`ticket_${ip}`, 5, 60 * 60)).success) {
        return NextResponse.json({ error: "طلبات كتير، حاول بعد شوية" }, { status: 429 });
    }
    try {
        const body = await request.json().catch(() => ({}));
        const sid = typeof body?.session_id === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(body.session_id) ? body.session_id : null;
        const user = await getSupportAuth(request).catch(() => null);
        const intake = parseIntake(body?.intake, user?.role || null);
        if (!sid || !intake) return NextResponse.json({ error: "اكتب اسمك ورقمك ونوع المشكلة الأول" }, { status: 400 });
        const key = chatKey(user?.uid, sid);
        const chat = (await chats().doc(key).get()).data();
        if (!(chat?.messages || []).some((m: any) => m.role === "user")) return NextResponse.json({ error: "اكتب شكوتك في الشات الأول" }, { status: 400 });
        if (chat?.state === "closed") return NextResponse.json({ error: "المحادثة دي خلصت، ابدأ محادثة جديدة" }, { status: 409 });
        await createTicket(key, { intake, userId: user?.uid || null, userRole: user?.role, reason: "user", request });
        return NextResponse.json({ chat: publicChat((await chats().doc(key).get()).data()) });
    } catch (e) {
        console.error("create ticket error:", e);
        return NextResponse.json({ error: "حصل خطأ، حاول تاني" }, { status: 500 });
    }
}
