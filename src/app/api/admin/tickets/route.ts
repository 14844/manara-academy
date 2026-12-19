import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/server-auth";
import { tickets } from "@/lib/support-tickets";

/** GET /api/admin/tickets — every ticket (newest first) for the support board. */
export async function GET(request: Request) {
    const user = await requirePermission(request, "tickets.manage");
    if (!user) return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
    const snap = await tickets().orderBy("created_at", "desc").limit(500).get();
    const list = snap.docs.map((d) => {
        const x = d.data();
        return {
            id: d.id,
            number: x.number,
            status: x.status,
            category: x.category,
            name: x.name,
            phone: x.phone,
            subject: x.subject,
            reason: x.reason,
            user_role: x.user_role,
            assignee_id: x.assignee_id,
            assignee_name: x.assignee_name,
            created_at: x.created_at,
            updated_at: x.updated_at,
            assigned_at: x.assigned_at || null,
            closed_at: x.closed_at || null,
            closed_by_name: x.closed_by_name || null,
            user_notified: !!x.user_notified,
        };
    });
    return NextResponse.json({ tickets: list, me: { uid: user.uid, name: user.profile?.full_name || user.email } });
}
