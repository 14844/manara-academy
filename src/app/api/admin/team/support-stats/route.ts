import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/server-auth";
import { tickets } from "@/lib/support-tickets";
import { platformCredit } from "@/lib/ticket-actions";

/**
 * GET /api/admin/team/support-stats?days=30 — how each support member is doing: tickets handled, how fast they
 * pick up / first reply / close, solved rate, and the ratings students and teachers gave after the chat closed.
 */
const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const mins = (ms: number | null) => (ms == null ? null : Math.round(ms / 60000));

export async function GET(request: Request) {
    const user = await requirePermission(request, "team.view");
    if (!user) return NextResponse.json({ error: "غير مصرح" }, { status: 403 });

    const daysRaw = Number(new URL(request.url).searchParams.get("days"));
    const days = [7, 30, 90, 365].includes(daysRaw) ? daysRaw : 30;
    const since = Date.now() - days * 24 * 60 * 60 * 1000;

    const snap = await tickets().where("created_at", ">=", since).orderBy("created_at", "desc").limit(5000).get();

    type M = {
        id: string;
        name: string;
        handled: number;
        closed: number;
        solved: number;
        open_now: number;
        pickup: number[];
        reply: number[];
        resolve: number[];
        stars: number[];
        stars_student: number[];
        stars_teacher: number[];
        dist: number[];
        comments: { stars: number; text: string; by_role: string; number: number; at: number }[];
    };
    const by: Record<string, M> = {};
    const get = (id: string, name: string): M => {
        if (by[id]) {
            if (by[id].name === "—" && name && name !== "—") by[id].name = name;
            return by[id];
        }
        return (by[id] = { id, name: name || "—", handled: 0, closed: 0, solved: 0, open_now: 0, pickup: [], reply: [], resolve: [], stars: [], stars_student: [], stars_teacher: [], dist: [0, 0, 0, 0, 0], comments: [] });
    };

    const teacherRatings: number[] = [];
    let ratedTotal = 0;
    let closedTotal = 0;

    for (const doc of snap.docs) {
        const t: any = doc.data();
        if (t.status === "closed") closedTotal++;

        // who handled it on the platform side: the closer (if support), else the current platform holder
        const platformCloser = t.status === "closed" && t.closed_by_side !== "instructor" ? t.closed_by : null;
        const holder = platformCloser || (t.owner !== "instructor" ? t.assignee_id : t.transferred_by) || null;
        const holderName = platformCloser ? t.closed_by_name : t.owner !== "instructor" ? t.assignee_name : t.transferred_by_name;
        if (holder) {
            const m = get(holder, holderName || "—");
            m.handled++;
            if (t.status !== "closed" && t.assignee_id === holder && t.owner !== "instructor") m.open_now++;
            if (platformCloser === holder) {
                m.closed++;
                if (t.outcome !== "unsolved") m.solved++;
                if (t.closed_at && (t.assigned_at || t.created_at)) m.resolve.push(t.closed_at - (t.assigned_at || t.created_at));
            } else if (t.owner === "instructor" && platformCredit(t)?.uid === holder) {
                // handed to the teacher: done for the platform member unless it comes back
                m.closed++;
                m.solved++;
            }
            // took it themselves (not assigned by admin) → how long the customer waited in the queue
            if (t.assigned_at && t.created_at && !t.assigned_by_name && t.assignee_id === holder) m.pickup.push(t.assigned_at - t.created_at);
        }
        for (const [uid, ms] of Object.entries(t.agent_reply || {})) {
            if (typeof ms === "number") get(uid, uid === t.assignee_id ? t.assignee_name : uid === t.closed_by ? t.closed_by_name : "—").reply.push(ms);
        }

        const r = t.rating;
        if (r?.stars) {
            ratedTotal++;
            if (r.side === "instructor") {
                teacherRatings.push(r.stars);
                continue;
            }
            if (!r.agent_id) continue;
            const m = get(r.agent_id, r.agent_name || "—");
            m.stars.push(r.stars);
            (r.by_role === "instructor" ? m.stars_teacher : m.stars_student).push(r.stars);
            m.dist[r.stars - 1]++;
            if (r.text) m.comments.push({ stars: r.stars, text: r.text, by_role: r.by_role, number: t.number, at: r.at });
        }
    }

    const round1 = (n: number | null) => (n == null ? null : Math.round(n * 10) / 10);
    const members = Object.values(by)
        .map((m) => ({
            id: m.id,
            name: m.name,
            handled: m.handled,
            closed: m.closed,
            open_now: m.open_now,
            solved_pct: m.closed ? Math.round((m.solved / m.closed) * 100) : null,
            pickup_min: mins(avg(m.pickup)),
            reply_min: mins(avg(m.reply)),
            resolve_min: mins(avg(m.resolve)),
            rating: round1(avg(m.stars)),
            rating_count: m.stars.length,
            rating_student: round1(avg(m.stars_student)),
            rating_student_count: m.stars_student.length,
            rating_teacher: round1(avg(m.stars_teacher)),
            rating_teacher_count: m.stars_teacher.length,
            dist: m.dist,
            comments: m.comments.sort((a, b) => b.at - a.at).slice(0, 30),
        }))
        .sort((a, b) => b.handled - a.handled);

    const allStars = members.flatMap((m) => m.dist.flatMap((n, i) => Array(n).fill(i + 1)));
    return NextResponse.json({
        days,
        summary: {
            tickets: snap.size,
            closed: closedTotal,
            rated: ratedTotal,
            rating: round1(avg(allStars)),
            reply_min: mins(avg(Object.values(by).flatMap((m) => m.reply))),
            teacher_closed_rating: round1(avg(teacherRatings)),
            teacher_closed_count: teacherRatings.length,
        },
        members,
    });
}
