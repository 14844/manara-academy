import { NextResponse } from "next/server";
import { getTeacherAuth } from "@/lib/teacher-auth";
import { teacherLogs } from "@/lib/teacher-log";

const PAGE = 50;
const MAX_SCAN = 1000;

/**
 * GET /api/instructor/team/log?member=&dept=&before= — the teacher's own log, newest first. Teacher only.
 * Filters run here (not in the query), so no composite indexes are needed.
 */
export async function GET(request: Request) {
    const user = await getTeacherAuth(request, "owner");
    if (!user) return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
    const q = new URL(request.url).searchParams;
    const member = q.get("member") || "";
    const dept = q.get("dept") || "";
    let before = Number(q.get("before")) || Date.now() + 60_000;

    const items: any[] = [];
    let scanned = 0;
    let more = true;
    while (more && items.length < PAGE && scanned < MAX_SCAN) {
        const snap = await teacherLogs(user.uid).where("at", "<", before).orderBy("at", "desc").limit(200).get();
        more = snap.size === 200;
        for (const d of snap.docs) {
            const e = d.data();
            scanned++;
            before = e.at;
            if ((member && e.actor_id !== member) || (dept && e.dept !== dept)) continue;
            items.push({ id: d.id, dept: e.dept, title: e.title, description: e.description, target_name: e.target_name, actor_id: e.actor_id, actor_name: e.actor_name, actor_type: e.actor_type, at: e.at });
            if (items.length === PAGE) {
                more = true;
                break;
            }
        }
    }
    return NextResponse.json({ items, next: more && items.length ? before : null });
}
