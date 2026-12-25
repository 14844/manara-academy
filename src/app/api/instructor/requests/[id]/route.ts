import { NextResponse } from "next/server";
import { getTeacherAuth } from "@/lib/teacher-auth";
import { checkRateLimitAsync } from "@/lib/rate-limiter";
import { teacherActor, ticketAction, ticketDetail, type Actor } from "@/lib/ticket-actions";

type Ctx = { params: Promise<{ id: string }> };
const ID = /^[A-Za-z0-9]{10,40}$/;

/** Teacher side (the teacher or his support department) of a ticket transferred by platform support. Logic lives in lib/ticket-actions. */
async function actor(request: Request): Promise<Actor | null> {
    const user = await getTeacherAuth(request, "support");
    return user ? teacherActor(user) : null;
}

export async function GET(request: Request, { params }: Ctx) {
    const a = await actor(request);
    if (!a) return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
    const { id } = await params;
    if (!ID.test(id)) return NextResponse.json({ error: "غير موجود" }, { status: 404 });
    const r = await ticketDetail(id, a);
    return NextResponse.json(r.body, { status: r.status });
}

/** POST { action: take | assign | message | note | close | return | retake, ... } */
export async function POST(request: Request, { params }: Ctx) {
    const a = await actor(request);
    if (!a) return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
    if (!(await checkRateLimitAsync(`req_act_${a.uid}`, 60, 60)).success) return NextResponse.json({ error: "طلبات كتير، استنى دقيقة" }, { status: 429 });
    const { id } = await params;
    if (!ID.test(id)) return NextResponse.json({ error: "غير موجود" }, { status: 404 });
    const r = await ticketAction(id, a, await request.json().catch(() => ({})), request);
    return NextResponse.json(r.body, { status: r.status });
}
