import { NextResponse } from "next/server";
import { getActiveServerAuth } from "@/lib/server-auth";
import { adminDb } from "@/lib/firebase/admin";
import { tickets } from "@/lib/support-tickets";
import { isOverdue } from "@/lib/ticket-actions";
import { GRANT_ROLE_LABEL } from "@/lib/retakes";

/**
 * GET /api/instructor/requests            the teacher's requests (transferred by platform support)
 * GET /api/instructor/requests?student=ID  only that student's requests + every retake granted to them in this teacher's courses
 */
export async function GET(request: Request) {
    const user = await getActiveServerAuth(request);
    if (!user || user.role !== "instructor") return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
    const student = new URL(request.url).searchParams.get("student");
    if (student && !/^[\w-]{1,80}$/.test(student)) return NextResponse.json({ error: "بيانات غير صالحة" }, { status: 400 });

    const snap = await tickets().where("instructor_id", "==", user.uid).limit(500).get();
    const rows = snap.docs
        .map((d) => {
            const t = d.data();
            return {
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
    return NextResponse.json({ requests: rows, retakes, me: user.uid });
}
