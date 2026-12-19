import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase/admin";
import { requirePermission } from "@/lib/server-auth";
import { STUDENT_HEARD_FROM } from "@/lib/signup-options";

/** GET /api/admin/instructor-insights — every teacher with where they heard of us, student range, activity and rating. */
export async function GET(request: Request) {
    const user = await requirePermission(request, "analytics.view");
    if (!user) return NextResponse.json({ error: "غير مصرح" }, { status: 403 });

    const profs = await adminDb.collection("profiles").where("role", "==", "instructor").limit(2000).get();
    const ids = profs.docs.map((d) => d.id);
    const chunks = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
    const privMap = new Map<string, any>();
    const metaMap = new Map<string, any>();
    for (const c of chunks(ids, 300)) {
        if (!c.length) continue;
        const [priv, meta] = await Promise.all([
            adminDb.getAll(...c.map((id) => adminDb.collection("profiles_private").doc(id))),
            adminDb.getAll(...c.map((id) => adminDb.collection("instructor_meta").doc(id))),
        ]);
        priv.forEach((s) => s.exists && privMap.set(s.id, s.data()));
        meta.forEach((s) => s.exists && metaMap.set(s.id, s.data()));
    }

    const teachers = profs.docs.map((d) => {
        const p = d.data();
        const pr = privMap.get(d.id) || {};
        const m = metaMap.get(d.id) || {};
        return {
            uid: d.id,
            name: p.full_name || "—",
            specialty: p.specialty || null,
            subject: p.subject || null,
            grades_taught: p.grades_taught || [],
            governorate: pr.governorate || null,
            teaching_mode: pr.teaching_mode || null,
            email: pr.email || null,
            phone: pr.phone || null,
            status: pr.status || null,
            plan_id: pr.plan_id || null,
            students_range: pr.students_range || null,
            heard_from: pr.heard_from || null,
            created_at: p.created_at || pr.created_at || null,
            visits: m.visits || 0,
            last_seen: m.last_seen || null,
            tour_seen: !!m.tour_seen_at,
            rating: m.rating || null,
            rating_dismissals: m.rating_dismissals || 0,
        };
    });
    // students: where they heard of us (count queries, no need to read every student)
    const students = await Promise.all(
        STUDENT_HEARD_FROM.map(async (s) => ({ id: s.id, n: (await adminDb.collection("profiles_private").where("student_heard_from", "==", s.id).count().get()).data().count })),
    );
    return NextResponse.json({ teachers, students });
}
