import { adminDb } from "@/lib/firebase/admin";
import { getEffectivePlan } from "@/lib/plans";
import { isDepartment, type TeamDepartment } from "@/lib/team-departments";

/**
 * Teacher teams (server only; Firestore rules deny clients).
 *   teacher_team/{memberUid}: instructor_id, name, email, departments[], status active|paused|removed, created_at
 * profiles_private.status of a member belongs to the PLATFORM (security block) and is never touched by the teacher.
 */
export interface TeamMember {
    uid: string;
    instructor_id: string;
    name: string;
    email: string;
    departments: TeamDepartment[];
    status: "active" | "paused" | "removed";
    created_at: string;
}

export const teamCol = () => adminDb.collection("teacher_team");

export function toMember(uid: string, d: FirebaseFirestore.DocumentData): TeamMember {
    return {
        uid,
        instructor_id: String(d.instructor_id || ""),
        name: String(d.name || ""),
        email: String(d.email || ""),
        departments: (Array.isArray(d.departments) ? d.departments : []).filter(isDepartment),
        status: d.status === "active" || d.status === "removed" ? d.status : "paused",
        created_at: String(d.created_at || ""),
    };
}

/** Every member of one teacher (removed ones included), oldest first. */
export async function loadTeam(instructorId: string): Promise<TeamMember[]> {
    const snap = await teamCol().where("instructor_id", "==", instructorId).get();
    return snap.docs.map((d) => toMember(d.id, d.data())).sort((a, b) => a.created_at.localeCompare(b.created_at) || a.uid.localeCompare(b.uid));
}

/**
 * Members who can really work now: active and inside the plan limit. When the plan drops, the oldest active
 * members keep working; the teacher picks others by pausing the ones he doesn't want.
 */
export function workingMembers(team: TeamMember[], limit: number): TeamMember[] {
    return team.filter((m) => m.status === "active").slice(0, Math.max(0, limit));
}

export async function teamLimitOf(instructorId: string): Promise<number> {
    const snap = await adminDb.doc(`profiles_private/${instructorId}`).get();
    return getEffectivePlan(snap.data()).plan.teamLimit;
}

/** Working members of the teacher's support department. Empty => tickets go to the teacher himself. */
export async function supportMembers(instructorId: string): Promise<{ uid: string; name: string }[]> {
    const [team, limit] = await Promise.all([loadTeam(instructorId), teamLimitOf(instructorId)]);
    const working = workingMembers(team, limit).filter((m) => m.departments.includes("support"));
    if (!working.length) return [];
    // members blocked by the platform can't work either
    const priv = await adminDb.getAll(...working.map((m) => adminDb.doc(`profiles_private/${m.uid}`)));
    return working.filter((_, i) => ["active", "approved"].includes(String(priv[i].data()?.status))).map((m) => ({ uid: m.uid, name: m.name }));
}

/** Open tickets held by someone who can't work on them any more go back to the team (or the teacher if no support is left). */
export async function releaseMemberTickets(instructorId: string, memberUid: string): Promise<number> {
    const snap = await adminDb.collection("support_tickets").where("assignee_id", "==", memberUid).get();
    const open = snap.docs.filter((d) => d.data().status !== "closed" && d.data().owner === "instructor" && d.data().instructor_id === instructorId);
    if (!open.length) return 0;
    const support = (await supportMembers(instructorId)).filter((m) => m.uid !== memberUid);
    const teacher = support.length ? null : (await adminDb.doc(`profiles/${instructorId}`).get()).data()?.full_name || "المدرس";
    const now = Date.now();
    const batch = adminDb.batch();
    for (const d of open) {
        batch.update(d.ref, { assignee_id: support.length ? null : instructorId, assignee_name: support.length ? null : teacher, updated_at: now });
        batch.create(d.ref.collection("events").doc(), { type: "released", text: support.length ? "رجعت لتيم الدعم" : "رجعت للمدرس", by_name: "النظام", meta: { team: "instructor" }, at: now, at_iso: new Date(now).toISOString() });
    }
    await batch.commit();
    return open.length;
}
