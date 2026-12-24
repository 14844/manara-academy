import { NextResponse } from "next/server";
import { getTeacherAuth } from "@/lib/teacher-auth";
import { loadTeam, supportMembers } from "@/lib/teacher-team";
import { adminDb } from "@/lib/firebase/admin";
import { tickets } from "@/lib/support-tickets";
import { isOverdue, teacherHolder } from "@/lib/ticket-actions";
import { GRANT_ROLE_LABEL } from "@/lib/retakes";

/**
 * GET /api/instructor/requests            the teacher's requests (transferred by platform support); the teacher also gets
 *                                         today's numbers and what each support member did
 * GET /api/instructor/requests?student=ID  only that student's requests + every retake granted to them in this teacher's courses
 */
const dayKey = (ms: number) => new Date(ms).toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });

export async function GET(request: Request) {
    const student = new URL(request.url).searchParams.get("student");
    const user = await getTeacherAuth(request, student ? ["support", "students"] : "support");
    if (!user) return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
    if (student && !/^[\w-]{1,80}$/.test(student)) return NextResponse.json({ error: "بيانات غير صالحة" }, { status: 400 });

    const [snap, support] = await Promise.all([tickets().where("instructor_id", "==", user.uid).limit(1000).get(), supportMembers(user.uid)]);
    const rows = snap.docs
        .map((d) => {
            const t = d.data();
            const holder = t.owner === "instructor" && t.status !== "closed" ? teacherHolder(t, support) : null;
            return {
                assignee_id: holder?.uid || null,
                assignee_name: holder?.name || null,
                closed_by: t.closed_by || null,
                closed_by_side: t.closed_by_side || null,
                team_reply: t.team_reply || {},
                id: d.id,
                number: t.number,
                status: t.status,
                owner: t.owner || "platform",
                category: t.category,
                name: t.name,
                phone: t.phone,
                user_id: t.user_id,
                subject: t.subject,
                course_title: t.course_title,
                transferred_at: t.transferred_at,
                transferred_by_name: t.transferred_by_name,
                transfer_note: t.transfer_note || null,
                instructor_due_at: t.instructor_due_at,
                instructor_first_reply_at: t.instructor_first_reply_at || null,
                last_customer_at: t.last_customer_at,
                last_agent_at: t.last_agent_at || null,
                outcome: t.outcome || null,
                closed_at: t.closed_at || null,
                closed_by_name: t.closed_by_name || null,
                overdue: isOverdue(t),
            };
        })
        .filter((r) => !student || r.user_id === student)
        .sort((a, b) => (b.transferred_at || 0) - (a.transferred_at || 0));

    let retakes: any[] = [];
    if (student) {
        const rs = await adminDb.collection("exam_retakes").where("student_id", "==", student).limit(100).get();
        for (const d of rs.docs) {
            const x = d.data();
            if (x.instructor_id && x.instructor_id !== user.uid) continue;
            const course = await adminDb.collection("courses").doc(String(x.course_id)).get();
            if (!course.exists || course.data()?.instructor_id !== user.uid) continue;
            let title = "امتحان";
            for (const m of course.data()?.modules || []) for (const l of m.lessons || []) if (String(l.id) === String(x.lesson_id)) title = l.title;
            (x.grants || []).forEach((g: any, i: number) =>
                retakes.push({ course_title: course.data()?.title, title, attempt: i + 2, by_name: g.by_name, by_role: GRANT_ROLE_LABEL[g.role || "instructor"], reason: g.reason, at: g.at }),
            );
        }
        retakes = retakes.sort((a, b) => b.at - a.at);
    }
    let stats: any = null;
    if (user.actor.isOwner && !student) {
        const today = dayKey(Date.now());
        const isToday = (ms?: number | null) => !!ms && dayKey(ms) === today;
        const solvedByTeam = (r: (typeof rows)[number]) => r.status === "closed" && r.closed_by_side === "instructor" && r.outcome !== "unsolved";
        const names = new Map<string, string>([[user.uid, user.actor.name]]);
        for (const m of await loadTeam(user.uid)) if (m.departments.includes("support") && (support.some((s) => s.uid === m.uid) || rows.some((r) => r.closed_by === m.uid))) names.set(m.uid, m.name);
        stats = {
            incoming: rows.filter((r) => isToday(r.transferred_at)).length,
            solved: rows.filter((r) => solvedByTeam(r) && isToday(r.closed_at)).length,
            late: rows.filter((r) => r.overdue).length,
            members: support.length
                ? [...names].map(([uid, name]) => {
                      const replies = rows.map((r) => r.team_reply[uid]).filter((x): x is number => typeof x === "number");
                      const mine = rows.filter((r) => solvedByTeam(r) && r.closed_by === uid);
                      return {
                          uid,
                          name,
                          holding: rows.filter((r) => r.assignee_id === uid).length,
                          today: mine.filter((r) => isToday(r.closed_at)).length,
                          solved: mine.length,
                          reply_min: replies.length ? Math.round(replies.reduce((a, b) => a + b, 0) / replies.length / 60000) : null,
                      };
                  })
                : [],
        };
    }
    return NextResponse.json({ requests: rows.map(({ team_reply: _r, ...r }) => r), retakes, stats, me: user.actor.uid, hasTeam: support.length > 0 });
}
