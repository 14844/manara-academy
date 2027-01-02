import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/server-auth";
import { ticketAction, ticketDetail, type Actor } from "@/lib/ticket-actions";

type Ctx = { params: Promise<{ id: string }> };
const ID = /^[A-Za-z0-9]{10,40}$/;

/** Platform side: support sees every ticket, a department only the ones handed to it (canSee). Logic lives in lib/ticket-actions (shared with the teacher side). */
async function actor(request: Request): Promise<Actor | null> {
    const user = await requirePermission(request, "tickets.view");
    if (!user) return null;
    return { uid: user.uid, name: user.profile?.full_name || user.email || "عضو الدعم", role: user.role, side: "platform" };
}

/** GET /api/admin/tickets/:id — ticket, live chat, audit trail, the student's courses and exams. */
export async function GET(request: Request, { params }: Ctx) {
    const a = await actor(request);
    if (!a) return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
    const { id } = await params;
    if (!ID.test(id)) return NextResponse.json({ error: "غير موجود" }, { status: 404 });
    const r = await ticketDetail(id, a);
    return NextResponse.json(r.body, { status: r.status });
}

/** POST { action: take | assign | takeback | message | note | close | transfer | retake | dept, ... } */
export async function POST(request: Request, { params }: Ctx) {
    const a = await actor(request);
    if (!a) return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
    const { id } = await params;
    if (!ID.test(id)) return NextResponse.json({ error: "غير موجود" }, { status: 404 });
    const r = await ticketAction(id, a, await request.json().catch(() => ({})), request);
    return NextResponse.json(r.body, { status: r.status });
}
