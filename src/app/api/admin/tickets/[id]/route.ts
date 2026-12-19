import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase/admin";
import { logActor, requirePermission } from "@/lib/server-auth";
import { logServerActivity } from "@/lib/server-activity-logger";
import { addEvent, appendChat, canSeeTicket, chats, supportTeam, tickets } from "@/lib/support-tickets";

type Ctx = { params: Promise<{ id: string }> };
const ID = /^[A-Za-z0-9]{10,40}$/;

/** GET /api/admin/tickets/:id — ticket, the live customer chat and the audit trail. */
export async function GET(request: Request, { params }: Ctx) {
    const user = await requirePermission(request, "tickets.manage");
    if (!user) return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
    const { id } = await params;
    if (!ID.test(id)) return NextResponse.json({ error: "غير موجود" }, { status: 404 });
    const s = await tickets().doc(id).get();
    if (!s.exists) return NextResponse.json({ error: "غير موجود" }, { status: 404 });
    const t = s.data()!;
    if (!canSeeTicket(t, user)) return NextResponse.json({ error: "التذكرة دي مع حد تاني من الفريق" }, { status: 403 });
    const [chat, ev] = await Promise.all([t.chat_key ? chats().doc(t.chat_key).get() : null, s.ref.collection("events").orderBy("at", "asc").limit(300).get()]);
    return NextResponse.json({
        ticket: { id: s.id, ...t },
        messages: chat?.data()?.messages || [],
        events: ev.docs.map((d) => ({ id: d.id, ...d.data() })),
        me: user.uid,
        isAdmin: user.role === "admin",
        team: user.role === "admin" ? await supportTeam() : undefined,
    });
}

/**
 * POST /api/admin/tickets/:id
 *   { action: "take" }           a support member takes an unassigned ticket; no hand-back, they must close it
 *   { action: "assign", to }     admin only: give / move a ticket to a team member
 *   { action: "message", text }  owner → customer, inside the same chat
 *   { action: "note", text }     internal note (the customer never sees it)
 *   { action: "close", outcome: "solved"|"unsolved", text, publicText? }  owner only; ends the chat
 */
export async function POST(request: Request, { params }: Ctx) {
    const user = await requirePermission(request, "tickets.manage");
    if (!user) return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
    const { id } = await params;
    if (!ID.test(id)) return NextResponse.json({ error: "غير موجود" }, { status: 404 });
    const body = await request.json().catch(() => ({}));
    const action = String(body?.action || "");
    const text = String(body?.text || "").replace(/[<>]/g, "").trim().slice(0, 2000);
    const publicText = String(body?.publicText || "").replace(/[<>]/g, "").trim().slice(0, 300);
    const ref = tickets().doc(id);
    const me = user.profile?.full_name || user.email || "عضو الدعم";
    const now = Date.now();

    let t: FirebaseFirestore.DocumentData;
    let title = "";

    if (action === "take" || action === "assign") {
        // take: a support member picks an unassigned ticket for themselves
        // assign: only the platform owner (admin) gives a ticket to a team member (or re-assigns it)
        let target = { uid: user.uid, name: me };
        if (action === "assign") {
            if (user.role !== "admin") return NextResponse.json({ error: "التوزيع لصاحب المنصة بس" }, { status: 403 });
            const member = (await supportTeam()).find((m) => m.uid === String(body?.to || ""));
            if (!member) return NextResponse.json({ error: "العضو ده مش في فريق الدعم" }, { status: 400 });
            target = { uid: member.uid, name: member.name };
        }
        try {
            t = await adminDb.runTransaction(async (tx) => {
                const d = (await tx.get(ref)).data();
                if (!d) throw new Error("NOT_FOUND");
                if (d.status === "closed") throw new Error("CLOSED");
                if (d.assignee_id === target.uid) throw new Error("SAME");
                if (d.assignee_id && action === "take") throw new Error(`TAKEN:${d.assignee_name}`);
                tx.update(ref, {
                    status: "in_progress",
                    assignee_id: target.uid,
                    assignee_name: target.name,
                    assigned_at: now,
                    assigned_by_name: action === "assign" ? me : null,
                    updated_at: now,
                });
                return d;
            });
        } catch (e: any) {
            const m = String(e?.message || "");
            if (m.startsWith("TAKEN:")) return NextResponse.json({ error: `${m.slice(6)} ماسك التذكرة دي، ومحدش غيره يقدر يشتغل عليها` }, { status: 409 });
            if (m === "SAME") return NextResponse.json({ ok: true });
            if (m === "CLOSED") return NextResponse.json({ error: "التذكرة مقفولة" }, { status: 400 });
            return NextResponse.json({ error: "غير موجود" }, { status: 404 });
        }
        const evText =
            action === "take"
                ? "استلم التذكرة"
                : t.assignee_id
                  ? `صاحب المنصة نقلها من ${t.assignee_name} إلى ${target.name}`
                  : `صاحب المنصة حوّلها لـ ${target.name}`;
        await addEvent(id, { type: "assigned", text: evText, by: user.uid, by_name: me, meta: { to: target.uid, to_name: target.name } });
        if (t.chat_key) await appendChat(t.chat_key, [{ role: "system", text: `👋 معاك ${target.name} من فريق دعم المنصة، وهيكمل معاك في نفس المحادثة.` }], { agent_name: target.name });
        title = action === "take" ? `استلام تذكرة #${t.number}` : `تحويل تذكرة #${t.number} إلى ${target.name}`;
    } else {
        const s = await ref.get();
        if (!s.exists) return NextResponse.json({ error: "غير موجود" }, { status: 404 });
        t = s.data()!;
        if (t.status === "closed") return NextResponse.json({ error: "التذكرة مقفولة" }, { status: 400 });
        if (t.assignee_id !== user.uid) return NextResponse.json({ error: t.assignee_id ? `${t.assignee_name} هو اللي ماسك التذكرة` : "استلم التذكرة الأول" }, { status: 403 });

        if (action === "message") {
            if (!text) return NextResponse.json({ error: "اكتب الرسالة" }, { status: 400 });
            if (t.chat_key) await appendChat(t.chat_key, [{ role: "agent", text, by_name: me }]);
            await ref.update({ updated_at: now, last_agent_at: now });
            title = `رد الدعم على تذكرة #${t.number}`;
        } else if (action === "note") {
            if (text.length < 2) return NextResponse.json({ error: "اكتب الملاحظة" }, { status: 400 });
            await addEvent(id, { type: "note", text, by: user.uid, by_name: me });
            await ref.update({ updated_at: now });
            title = `ملاحظة داخلية على تذكرة #${t.number}`;
        } else if (action === "close") {
            const outcome = body?.outcome === "unsolved" ? "unsolved" : "solved";
            if (text.length < 5) return NextResponse.json({ error: "اكتب اللي حصل باختصار (للسجل)" }, { status: 400 });
            await ref.update({ status: "closed", outcome, resolution: text, resolution_public: publicText || null, closed_at: now, closed_by: user.uid, closed_by_name: me, updated_at: now });
            if (t.chat_key) {
                const msg =
                    outcome === "solved"
                        ? `✅ شكوتك رقم #${t.number} اتحلت${publicText ? `: ${publicText}` : "."}\n\nالمحادثة دي خلصت. لو عندك أي مشكلة تانية ابدأ محادثة جديدة.`
                        : `شكوتك رقم #${t.number} اتقفلت${publicText ? `: ${publicText}` : "."}\n\nالمحادثة دي خلصت. لو محتاج حاجة تانية ابدأ محادثة جديدة.`;
                await appendChat(t.chat_key, [{ role: "system", text: msg }], { state: "closed" });
            }
            await addEvent(id, { type: "closed", text, by: user.uid, by_name: me, meta: { outcome, ...(publicText ? { public: publicText } : {}) } });
            title = `قفل تذكرة #${t.number} (${outcome === "solved" ? "اتحلت" : "متحلتش"})`;
        } else {
            return NextResponse.json({ error: "إجراء غير معروف" }, { status: 400 });
        }
    }

    await logServerActivity(
        {
            action: `support_ticket_${action}`,
            category: "ai_support",
            title,
            description: `${me} — تذكرة #${t.number} (${t.name} ${t.phone})${text ? `: ${text.slice(0, 200)}` : ""}`,
            status: action === "close" ? "success" : "info",
            ...logActor(user),
            metadata: { ticket_id: id, ticket_number: t.number, action },
        },
        request,
    );
    return NextResponse.json({ ok: true });
}
