import { adminDb } from "@/lib/firebase/admin";
import { MAX_ATTEMPTS, allowedFrom, attemptRef, loadLesson, retakeRef, type RetakeGrant } from "@/lib/exam-attempts";
import { logServerActivity } from "@/lib/server-activity-logger";

export type GrantBy = { uid: string; name: string; role: "instructor" | "support" | "admin"; /** the course owner when a team member acts for the teacher */ teacherId?: string };

export const GRANT_ROLE_LABEL: Record<string, string> = { instructor: "المدرس", support: "دعم المنصة", admin: "إدارة المنصة" };

/**
 * One more attempt for a student on an exam. Shared by the teacher (student page / requests),
 * platform support (ticket page) and admin. Old submissions stay; the grant is logged and shown in the student's file.
 */
export async function grantRetake(
    opts: { studentId: string; courseId: string; lessonId: string; reason: string; by: GrantBy; ticketId?: string },
    request?: Request,
): Promise<{ ok: true; attempt: number; lessonTitle: string; studentName: string } | { ok: false; status: number; error: string }> {
    const { studentId, courseId, lessonId, by } = opts;
    const reason = String(opts.reason || "").replace(/[<>]/g, "").trim().slice(0, 300);
    if (reason.length < 3) return { ok: false, status: 400, error: "اكتب السبب (مثلاً: ظرف صحي، النت فصل)" };

    const found = await loadLesson(courseId, lessonId);
    if (!found || (found.lesson.type !== "exam" && found.lesson.type !== "assignment")) return { ok: false, status: 404, error: "الامتحان مش موجود" };
    if (by.role === "instructor" && found.course.instructor_id !== (by.teacherId || by.uid)) return { ok: false, status: 403, error: "الكورس ده مش بتاعك" };

    const subs = await adminDb.collection("submissions").where("student_id", "==", studentId).where("course_id", "==", courseId).where("lesson_id", "==", String(lessonId)).get();
    const used = subs.size;
    if (used === 0) return { ok: false, status: 400, error: "الطالب لسه ممتحنش الامتحان ده" };
    const running = await attemptRef(studentId, lessonId).get();
    if (running.exists && running.data()?.status === "in_progress") return { ok: false, status: 409, error: "الطالب بيمتحن دلوقتي" };

    const result = await adminDb.runTransaction(async (t) => {
        const ref = retakeRef(studentId, lessonId);
        const snap = await t.get(ref);
        const grants = ((snap.exists ? snap.data()?.grants : null) || []) as RetakeGrant[];
        const allowed = allowedFrom({ grants });
        if (used < allowed) return "PENDING" as const;
        if (allowed >= MAX_ATTEMPTS) return "MAX" as const;
        const g: RetakeGrant & { role: string; ticket_id?: string | null } = { by: by.uid, by_name: by.name, role: by.role, reason, at: Date.now(), ticket_id: opts.ticketId || null };
        t.set(ref, { student_id: studentId, course_id: courseId, instructor_id: found.course.instructor_id, lesson_id: String(lessonId), grants: [...grants, g], updated_at: Date.now() }, { merge: true });
        return used + 1;
    });
    if (result === "PENDING") return { ok: false, status: 409, error: "الطالب معاه محاولة متاحة لسه مستخدمهاش" };
    if (result === "MAX") return { ok: false, status: 400, error: `وصل للحد الأقصى (${MAX_ATTEMPTS} محاولات)` };

    const student = await adminDb.collection("profiles").doc(studentId).get();
    const lessonTitle = String(found.lesson.title || "الامتحان");
    const studentName = String(student.data()?.full_name || "الطالب");
    // teacher side: the caller writes it in the teacher's own log, not in the platform log
    if (by.role === "instructor") return { ok: true, attempt: result, lessonTitle, studentName };
    await logServerActivity(
        {
            action: "exam_retake_granted",
            category: "course",
            title: "السماح بإعادة امتحان",
            description: `${by.name} (${GRANT_ROLE_LABEL[by.role]}) سمح للطالب ${student.data()?.full_name || studentId} بمحاولة رقم ${result} في "${lessonTitle}" — ${found.course.title || courseId} — السبب: ${reason}`,
            status: "success",
            user_id: by.uid,
            user_name: by.name,
            user_role: (by.role === "support" ? "support_team" : by.role) as any,
            target_user_id: found.course.instructor_id,
            metadata: { course_id: courseId, lesson_id: String(lessonId), student_id: studentId, attempt: result, reason, granted_by_role: by.role, ticket_id: opts.ticketId || null },
        },
        request,
    );
    return { ok: true, attempt: result, lessonTitle, studentName };
}
