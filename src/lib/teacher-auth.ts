import { adminDb } from "@/lib/firebase/admin";
import { getServerAuth, isAccountActive, logAccessDenied, type ServerUser } from "@/lib/server-auth";
import { getEffectivePlan } from "@/lib/plans";
import { loadTeam, teamCol, toMember, workingMembers } from "@/lib/teacher-team";
import type { TeamDepartment } from "@/lib/team-departments";

/**
 * Who is working in the teacher area.
 * `uid` / `role` / `profile` are the TEACHER's, so ownership checks (course.instructor_id === user.uid) are the same
 * for the teacher and the team. `actor` is the real person (for logs), `real` the real session user.
 */
export interface TeacherUser extends ServerUser {
    actor: { uid: string; name: string; isOwner: boolean };
    real: ServerUser;
    /** null = the teacher (or admin): everything allowed. */
    departments: TeamDepartment[] | null;
}

/** "any" = every working member. "owner" = the teacher only, no team member. */
export type TeacherNeed = TeamDepartment | readonly TeamDepartment[] | "any" | "owner";

const nameOf = (u: ServerUser) => u.profile?.full_name || u.email || u.uid;

/** Can this user do work of `need`? The teacher and admin always can. */
export function hasDepartment(user: TeacherUser, need: TeacherNeed): boolean {
    if (!user.departments) return true;
    if (need === "any") return true;
    if (need === "owner") return false;
    const list = typeof need === "string" ? [need] : need;
    return list.some((d) => user.departments!.includes(d as TeamDepartment));
}

/** Turn a signed-in user into a TeacherUser. Null when they may not work in any teacher area right now. */
export async function resolveTeacher(user: ServerUser | null): Promise<TeacherUser | null> {
    if (!user || !isAccountActive(user)) return null;
    if (user.role === "instructor" || user.role === "admin") {
        return { ...user, actor: { uid: user.uid, name: nameOf(user), isOwner: true }, real: user, departments: null };
    }
    if (user.role !== "teacher_assistant") return null;

    const snap = await teamCol().doc(user.uid).get();
    if (!snap.exists) return null;
    const member = toMember(snap.id, snap.data()!);
    if (member.status !== "active" || !member.instructor_id || !member.departments.length) return null;

    const [pub, priv, team] = await Promise.all([
        adminDb.doc(`profiles/${member.instructor_id}`).get(),
        adminDb.doc(`profiles_private/${member.instructor_id}`).get(),
        loadTeam(member.instructor_id),
    ]);
    const profile = pub.data() || {};
    const privateData = priv.data() || {};
    // the teacher's own account must be a working teacher account
    if (profile.role !== "instructor" || !["active", "approved"].includes(String(privateData.status || profile.status))) return null;
    if (!workingMembers(team, getEffectivePlan(privateData).plan.teamLimit).some((m) => m.uid === user.uid)) return null;

    return {
        uid: member.instructor_id,
        email: privateData.email || "",
        role: "instructor",
        status: privateData.status || profile.status,
        profile: { ...profile, phone: privateData.phone || "", email: privateData.email || "" },
        actor: { uid: user.uid, name: member.name || nameOf(user), isOwner: false },
        real: user,
        departments: member.departments,
    };
}

/** The gate of every /api/instructor route: teacher, admin (where it was allowed before), or a member with the department. */
export async function getTeacherAuth(request: Request, need: TeacherNeed, opts: { admin?: boolean } = {}): Promise<TeacherUser | null> {
    const real = await getServerAuth(request);
    if (real?.role === "admin" && !opts.admin) return null;
    const user = await resolveTeacher(real);
    if (!user) return null;
    if (!hasDepartment(user, need)) {
        logAccessDenied(request, user.real, `teacher:${typeof need === "string" ? need : need.join("|")}`, "missing_permission");
        return null;
    }
    return user;
}
