import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/server-auth";
import { canSeeTicket, supportTeam, tickets } from "@/lib/support-tickets";

const dayKey = (ms: number) => new Date(ms).toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });

/**
 * GET /api/admin/tickets
 *  support member → only unassigned tickets + their own
 *  admin          → everything + the team and per-member stats (active, closed today / yesterday / day before, total)
 */
export async function GET(request: Request) {
    const user = await requirePermission(request, "tickets.manage");
    if (!user) return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
    const isAdmin = user.role === "admin";
    const snap = await tickets().orderBy("created_at", "desc").limit(1000).get();
    const all = snap.docs.map((d) => {
        const x = d.data();
        return {
            id: d.id,
            number: x.number,
            status: x.status,
            category: x.category,
            name: x.name,
            phone: x.phone,
            subject: x.subject,
            assignee_id: x.assignee_id || null,
            assignee_name: x.assignee_name || null,
            assigned_by_name: x.assigned_by_name || null,
            created_at: x.created_at,
            assigned_at: x.assigned_at || null,
            closed_at: x.closed_at || null,
            closed_by_name: x.closed_by_name || null,
            outcome: x.outcome || null,
            last_customer_at: x.last_customer_at || null,
            last_agent_at: x.last_agent_at || null,
        };
    });
    const list = all.filter((t) => canSeeTicket(t, user));

    let team: any[] | undefined;
    if (isAdmin) {
        const now = Date.now();
        const days = [0, 1, 2].map((i) => dayKey(now - i * 86400000));
        const members = await supportTeam();
        team = members.map((m) => {
            const mine = all.filter((t) => t.assignee_id === m.uid);
            const closed = mine.filter((t) => t.status === "closed" && t.closed_at);
            const per = days.map((k) => closed.filter((t) => dayKey(t.closed_at!) === k).length);
            return { ...m, active: mine.filter((t) => t.status === "in_progress").length, today: per[0], yesterday: per[1], before: per[2], total: closed.length };
        });
    }
    return NextResponse.json({ tickets: list, me: { uid: user.uid, name: user.profile?.full_name || user.email }, isAdmin, team });
}
