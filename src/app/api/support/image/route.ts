import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { supabaseAdmin, SUPABASE_BUCKET } from "@/lib/supabase/admin";
import { detectImageMime } from "@/lib/media-security";
import { checkRateLimitAsync, getClientIp } from "@/lib/rate-limiter";
import { getServerAuth } from "@/lib/server-auth";
import { hasPermission } from "@/lib/permissions";
import { appendChat, chatKey, chats, publicChat, tickets } from "@/lib/support-tickets";
import { MAX_CHAT_IMAGES } from "@/lib/ticket-categories";

export const runtime = "nodejs";

/**
 * Images in the support chat. Images only (PNG/JPEG/WEBP, ≤ 5MB), max 5 per chat.
 * The chat bot can't read images (it says so); once a person has the ticket they see them.
 * Stored privately in Supabase under support/<chatKey>/…; only the path is saved (never an expiring link).
 * Viewing goes through GET here: the chat's owner, platform support, or the teacher holding the ticket.
 */

const MAX_BYTES = 5 * 1024 * 1024;
const SID = /^[A-Za-z0-9_-]{8,64}$/;
const PATH = /^support\/([A-Za-z0-9_-]{8,140})\/[A-Za-z0-9-]{10,60}\.(png|jpg|webp)$/;
const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
const BOT_NOTE = "أنا الآلي ومبقدرش أقرأ الصور 🙏 اكتبلي المشكلة بالكلام وأنا أساعدك. ولو شكوتك اتحولت لفريق الدعم، هيقدروا يشوفوا الصورة.";

const isStaff = (u: any) => !!u && hasPermission(u.role, "tickets.manage");

/** POST raw image body. Headers: x-session-id (customer) or x-ticket-id (support / teacher replying with an image). */
export async function POST(request: Request) {
    const ip = getClientIp(request);
    if (!(await checkRateLimitAsync(`chat_img_${ip}`, 10, 10 * 60)).success) return NextResponse.json({ error: "صور كتير، استنى شوية" }, { status: 429 });
    const user = await getServerAuth(request).catch(() => null);
    const sid = request.headers.get("x-session-id") || "";
    const ticketId = request.headers.get("x-ticket-id") || "";

    // who is sending, and into which chat
    let key = "";
    let asAgent: { name: string; team: "platform" | "instructor" } | null = null;
    if (ticketId) {
        if (!/^[A-Za-z0-9]{10,40}$/.test(ticketId) || !user) return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
        const t = (await tickets().doc(ticketId).get()).data();
        if (!t?.chat_key || t.status === "closed") return NextResponse.json({ error: "التذكرة مقفولة" }, { status: 400 });
        const teacher = user.role === "instructor" && t.owner === "instructor" && t.assignee_id === user.uid;
        const support = isStaff(user) && t.owner !== "instructor" && t.assignee_id === user.uid;
        if (!teacher && !support) return NextResponse.json({ error: "اللي ماسك التذكرة بس يقدر يبعت" }, { status: 403 });
        key = t.chat_key;
        asAgent = { name: user.profile?.full_name || user.email || "الدعم", team: teacher ? "instructor" : "platform" };
    } else {
        if (!SID.test(sid)) return NextResponse.json({ error: "بيانات غير صالحة" }, { status: 400 });
        key = chatKey(user?.uid, sid);
    }

    const chat = (await chats().doc(key).get()).data() || {};
    if (chat.state === "closed") return NextResponse.json({ error: "المحادثة دي خلصت، ابدأ محادثة جديدة" }, { status: 400 });
    if (!asAgent && !chat.intake) return NextResponse.json({ error: "اكتب اسمك ونوع المشكلة الأول" }, { status: 400 });
    const used = (chat.messages || []).filter((m: any) => m.image).length;
    if (used >= MAX_CHAT_IMAGES) return NextResponse.json({ error: `الحد الأقصى ${MAX_CHAT_IMAGES} صور في المحادثة` }, { status: 400 });

    const buf = new Uint8Array(await request.arrayBuffer());
    if (!buf.byteLength) return NextResponse.json({ error: "الصورة فاضية" }, { status: 400 });
    if (buf.byteLength > MAX_BYTES) return NextResponse.json({ error: "الصورة أكبر من 5 ميجا" }, { status: 400 });
    const mime = detectImageMime(buf);
    if (!mime || !EXT[mime]) return NextResponse.json({ error: "مسموح بالصور بس (PNG أو JPG أو WEBP)" }, { status: 415 });

    const path = `support/${key}/${randomUUID()}.${EXT[mime]}`;
    const { error } = await supabaseAdmin.storage.from(SUPABASE_BUCKET).upload(path, buf, { contentType: mime, upsert: false });
    if (error) return NextResponse.json({ error: "معرفناش نرفع الصورة، جرّب تاني" }, { status: 500 });

    const now = Date.now();
    const lines: any[] = asAgent
        ? [{ role: "agent", text: "📷 صورة", image: path, by_name: asAgent.name, by_team: asAgent.team }]
        : [{ role: "user", text: "📷 صورة", image: path }];
    if (!asAgent && chat.state !== "ticket") lines.push({ role: "assistant", text: BOT_NOTE });
    const next = await appendChat(key, lines);
    if (chat.ticket_id) {
        await tickets()
            .doc(chat.ticket_id)
            .update(asAgent ? { updated_at: now, last_agent_at: now } : { updated_at: now, last_customer_at: now })
            .catch(() => {});
    }
    return NextResponse.json({ chat: publicChat(next), left: MAX_CHAT_IMAGES - used - 1 });
}

/** GET ?path=support/…&sid=… — streams the image to someone allowed to see that chat. */
export async function GET(request: Request) {
    const url = new URL(request.url);
    const path = url.searchParams.get("path") || "";
    const sid = url.searchParams.get("sid") || "";
    const m = PATH.exec(path);
    if (!m) return new NextResponse("Not found", { status: 404 });
    const key = m[1];
    const user = await getServerAuth(request).catch(() => null);

    let allowed = isStaff(user) || (SID.test(sid) && chatKey(user?.uid, sid) === key);
    if (!allowed && user?.role === "instructor") {
        const t = await tickets().where("chat_key", "==", key).limit(1).get();
        allowed = !t.empty && t.docs[0].data().instructor_id === user.uid;
    }
    if (!allowed) return new NextResponse("Forbidden", { status: 403 });

    const { data, error } = await supabaseAdmin.storage.from(SUPABASE_BUCKET).download(path);
    if (error || !data) return new NextResponse("Not found", { status: 404 });
    return new NextResponse(await data.arrayBuffer(), {
        headers: { "Content-Type": data.type || "image/jpeg", "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" },
    });
}
