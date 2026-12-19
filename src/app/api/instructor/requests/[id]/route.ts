import { NextResponse } from "next/server";
import { getActiveServerAuth } from "@/lib/server-auth";
import { checkRateLimitAsync } from "@/lib/rate-limiter";
import { ticketAction, ticketDetail, type Actor } from "@/lib/ticket-actions";

type Ctx = { params: Promise<{ id: string }> };
const ID = /^[A-Za-z0-9]{10,40}$/;

/** Teacher side of a ticket transferred by platform support. Logic lives in lib/ticket-actions. */
async function actor(request: Request): Promise<Actor | null> {
    const user = await getActiveServerAuth(request);
    if (!user || user.role !== "instructor") return null;
    return { uid: user.uid, name: user.profile?.full_name || user.email || "المدرس", role: user.role, side: "instructor" };
}

export async function GET(request: Request, { params }: Ctx) {
    const a = await actor(request);
    if (!a) return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
    const { id } = await params;
    if (!ID.test(id)) return NextResponse.json({ error: "غير موجود" }, { status: 404 });
    const r = await ticketDetail(id, a);
    return NextResponse.json(r.body, { status: r.status });
}

/** POST { action: message | note | close | return | retake, ... } */
export async function POST(request: Request, { params }: Ctx) {
    const a = await actor(request);
    if (!a) return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
    if (!(await checkRateLimitAsync(`req_act_${a.uid}`, 60, 60)).success) return NextResponse.json({ error: "طلبات كتير، استنى دقيقة" }, { status: 429 });
    const { id } = await params;
    if (!ID.test(id)) return NextResponse.json({ error: "غير موجود" }, { status: 404 });
    const r = await ticketAction(id, a, await request.json().catch(() => ({})), request);
    return NextResponse.json(r.body, { status: r.status });
}
