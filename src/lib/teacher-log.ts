import { adminDb } from "@/lib/firebase/admin";
import { logServerActivity } from "@/lib/server-activity-logger";
import { logActor } from "@/lib/server-auth";
import type { TeacherUser } from "@/lib/teacher-auth";
import type { TeamDepartment } from "@/lib/team-departments";

/**
 * The teacher's own log: what he and each member did (grading, holds, content, support, money).
 * Only the teacher can read it, nobody can edit or delete it, and the platform log never gets a copy.
 *   teacher_logs/{instructorId}/entries/{id}
 */
export interface TeacherLogInput {
    dept: TeamDepartment | "team";
    action: string;
    title: string;
    description: string;
    target_id?: string;
    target_name?: string;
}

export const teacherLogs = (instructorId: string) => adminDb.collection("teacher_logs").doc(instructorId).collection("entries");

/** Never throws. An admin acting on a teacher's data is platform work, so it stays in the platform log. */
export async function logTeacher(user: TeacherUser, entry: TeacherLogInput, request?: Request): Promise<void> {
    try {
        if (user.real.role === "admin") {
            await logServerActivity(
                { action: entry.action, category: "admin_action", title: entry.title, description: entry.description, status: "success", ...logActor(user.real), target_user_id: entry.target_id, target_user_name: entry.target_name },
                request,
            );
            return;
        }
        const now = Date.now();
        await teacherLogs(user.uid).add({
            dept: entry.dept,
            action: entry.action.slice(0, 64),
            title: entry.title.slice(0, 150),
            description: entry.description.slice(0, 1000),
            target_id: entry.target_id || null,
            target_name: entry.target_name || null,
            actor_id: user.actor.uid,
            actor_name: user.actor.name,
            actor_type: user.actor.isOwner ? "teacher" : "member",
            at: now,
            at_iso: new Date(now).toISOString(),
        });
    } catch (err) {
        console.error("Teacher log failed:", err);
    }
}
