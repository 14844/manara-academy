import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/server-auth";
import { hasPermission } from "@/lib/permissions";
import { deptOf } from "@/lib/ticket-categories";
import { supportTeam, tickets } from "@/lib/support-tickets";
import { isOverdue, platformCredit, staffSees } from "@/lib/ticket-actions";

const dayKey = (ms: number) => new Date(ms).toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });

/**
 * GET /api/admin/tickets
 *  support member → every ticket (also after a transfer to a teacher)
 *  finance, content, marketing → only tickets support handed to their department
 *  admin          → + per-member stats + per-teacher stats (open, overdue, avg first reply, sent back)
 * A ticket that is with a teacher counts as solved for whoever transferred it, until it comes back.
 */
export async function GET(request: Request) {
    const user = await requirePermission(request, "tickets.view");
    if (!user) return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
    const isAdmin = user.role === "admin";
    const now = Date.now();
    const snap = await tickets().orderBy("created_at", "desc").limit(1000).get();
    const all = snap.docs.filter((d) => staffSees(user.role, d.data())).map((d) => {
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
                user_role: x.user_role || null,
                account_stopped: !!x.account_stopped,
                dept: x.dept || null,
                owner: x.owner || "platform",
                instructor_id: x.instructor_id || null,
                instructor_name: x.instructor_name || null,
                course_title: x.course_title || null,
                transferred_at: x.transferred_at || null,
                transferred_by_name: x.transferred_by_name || null,
                instructor_due_at: x.instructor_due_at || null,
                instructor_first_reply_at: x.instructor_first_reply_at || null,
                returned_count: x.returned_count || 0,
                overdue: isOverdue(x, now),
                credit: platformCredit(x),
        };
    });
    const rows = all;

    let team: any[] | undefined;
    let instructors: any[] | undefined;
    if (isAdmin) {
        const days = [0, 1, 2].map((i) => dayKey(now - i * 86400000));
        const members = await supportTeam();
        team = members.map((m) => {
            const mine = rows.filter((t) => t.assignee_id === m.uid && t.owner !== "instructor");
            const done = rows.filter((t) => t.credit?.uid === m.uid);
            const per = days.map((k) => done.filter((t) => dayKey(t.credit!.at) === k).length);
            const transferred = done.filter((t) => t.owner === "instructor").length;
            return { ...m, active: mine.filter((t) => t.status === "in_progress").length, today: per[0], yesterday: per[1], before: per[2], total: done.length, transferred };
        });
        const byTeacher: Record<string, any> = {};
        for (const t of rows) {
            if (!t.instructor_id) continue;
            const s = (byTeacher[t.instructor_id] ||= { uid: t.instructor_id, name: t.instructor_name, open: 0, overdue: 0, closed: 0, returned: 0, replies: [] as number[] });
            if (t.owner === "instructor" && t.status !== "closed") s.open++;
            if (t.overdue) s.overdue++;
            if (t.status === "closed" && t.owner === "instructor") s.closed++;
            s.returned += t.returned_count;
            if (t.instructor_first_reply_at && t.transferred_at) s.replies.push((t.instructor_first_reply_at - t.transferred_at) / 60000);
        }
        instructors = Object.values(byTeacher).map(({ replies, ...s }: any) => ({ ...s, avg_reply_min: replies.length ? Math.round(replies.reduce((a: number, b: number) => a + b, 0) / replies.length) : null }));
    }
    return NextResponse.json({ dept: hasPermission(user.role, "tickets.manage") ? null : deptOf(user.role), tickets: rows, me: { uid: user.uid, name: user.profile?.full_name || user.email }, isAdmin, team, instructors });
}
