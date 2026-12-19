import { NextResponse } from "next/server";
import { logActor, requirePermission } from "@/lib/server-auth";
import { logServerActivity } from "@/lib/server-activity-logger";
import { addEvent, chats, tickets } from "@/lib/support-tickets";

type Ctx = { params: Promise<{ id: string }> };
const ID = /^[A-Za-z0-9]{10,40}$/;

/** GET /api/admin/tickets/:id — the ticket, its chat transcript and the full timeline. */
export async function GET(request: Request, { params }: Ctx) {
    const user = await requirePermission(request, "tickets.manage");
    if (!user) return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
    const { id } = await params;
    if (!ID.test(id)) return NextResponse.json({ error: "غير موجود" }, { status: 404 });
    const s = await tickets().doc(id).get();
    if (!s.exists) return NextResponse.json({ error: "غير موجود" }, { status: 404 });
    const { access_token: _t, ...ticket } = s.data()!;
    const ev = await s.ref.collection("events").orderBy("at", "asc").limit(500).get();
    return NextResponse.json({ ticket: { id: s.id, ...ticket }, events: ev.docs.map((d) => ({ id: d.id, ...d.data() })) });
}

/**
 * POST /api/admin/tickets/:id { action: "take" | "release" | "note" | "close" | "reopen", text?, publicText? }
 * Every change is a timeline event + an activity log entry. Dates come from the server only.
 */
export async function POST(request: Request, { params }: Ctx) {
    const user = await requirePermission(request, "tickets.manage");
    if (!user) return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
    const { id } = await params;
    if (!ID.test(id)) return NextResponse.json({ error: "غير موجود" }, { status: 404 });
    const body = await request.json().catch(() => ({}));
    const action = String(body?.action || "");
    const text = String(body?.text || "").trim().slice(0, 2000);
    const publicText = String(body?.publicText || "").trim().slice(0, 300);
    const ref = tickets().doc(id);
    const s = await ref.get();
    if (!s.exists) return NextResponse.json({ error: "غير موجود" }, { status: 404 });
    const t = s.data()!;
    const me = user.profile?.full_name || user.email || "عضو الدعم";
    const now = Date.now();
    let title = "";

    if (action === "take") {
        if (t.status === "closed") return NextResponse.json({ error: "التذكرة مقفولة" }, { status: 400 });
        if (t.assignee_id && t.assignee_id !== user.uid && !body?.force) {
            return NextResponse.json({ error: `${t.assignee_name} شغال عليها بالفعل`, taken: true }, { status: 409 });
        }
        await ref.update({ status: "in_progress", assignee_id: user.uid, assignee_name: me, assigned_at: now, updated_at: now });
        await addEvent(id, { type: "assigned", text: t.assignee_id && t.assignee_id !== user.uid ? `استلمها بدل ${t.assignee_name}` : "استلم التذكرة وبدأ يشتغل عليها", by: user.uid, by_name: me });
        title = `استلام تذكرة #${t.number}`;
    } else if (action === "release") {
        if (t.assignee_id !== user.uid && user.role !== "admin") return NextResponse.json({ error: "مش انت الماسكها" }, { status: 403 });
        await ref.update({ status: t.status === "closed" ? "closed" : "open", assignee_id: null, assignee_name: null, updated_at: now });
        await addEvent(id, { type: "released", text: "ساب التذكرة لحد تاني", by: user.uid, by_name: me });
        title = `ترك تذكرة #${t.number}`;
    } else if (action === "note") {
        if (text.length < 2) return NextResponse.json({ error: "اكتب الملاحظة" }, { status: 400 });
        await ref.update({ updated_at: now });
        await addEvent(id, { type: "note", text, by: user.uid, by_name: me });
        title = `ملاحظة على تذكرة #${t.number}`;
    } else if (action === "close") {
        if (t.status === "closed") return NextResponse.json({ error: "مقفولة بالفعل" }, { status: 400 });
        if (text.length < 5) return NextResponse.json({ error: "اكتب اتحلت إزاي (الحل)" }, { status: 400 });
        await ref.update({
            status: "closed",
            resolution: text,
            resolution_public: publicText || null,
            closed_at: now,
            closed_by: user.uid,
            closed_by_name: me,
            assignee_id: t.assignee_id || user.uid,
            assignee_name: t.assignee_name || me,
            user_notified: false,
            updated_at: now,
        });
        if (t.chat_key) await chats().doc(t.chat_key).set({ ticket_status: "closed" }, { merge: true });
        await addEvent(id, { type: "closed", text, by: user.uid, by_name: me, meta: publicText ? { public: publicText } : undefined });
        title = `قفل تذكرة #${t.number}`;
    } else if (action === "reopen") {
        if (t.status !== "closed") return NextResponse.json({ error: "التذكرة مش مقفولة" }, { status: 400 });
        await ref.update({ status: t.assignee_id ? "in_progress" : "open", closed_at: null, closed_by: null, closed_by_name: null, updated_at: now });
        if (t.chat_key) await chats().doc(t.chat_key).set({ ticket_status: "open", ticket_id: id }, { merge: true });
        await addEvent(id, { type: "reopened", text: text || "اتفتحت تاني", by: user.uid, by_name: me });
        title = `إعادة فتح تذكرة #${t.number}`;
    } else {
        return NextResponse.json({ error: "إجراء غير معروف" }, { status: 400 });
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
