import { adminDb } from "@/lib/firebase/admin";
import { logServerActivity } from "@/lib/server-activity-logger";
import { plainText } from "@/lib/rich-text";
import { contentRef, withContent } from "@/lib/course-content";

/** Server-side exam attempts: the clock, the answers and the device lock all live here, never on the client. */

/** A student gets one attempt; every extra attempt must be granted by the course instructor (or admin). */
export const BASE_ATTEMPTS = 1;
/** hard ceiling on attempts per exam, grants included */
export const MAX_ATTEMPTS = 6;

export type RetakeGrant = { by: string; by_name: string; reason: string; at: number };
export const retakeRef = (uid: string, lessonId: string) => adminDb.collection("exam_retakes").doc(`${uid}_${lessonId}`);
export const allowedFrom = (d: { grants?: RetakeGrant[] } | undefined) => Math.min(MAX_ATTEMPTS, BASE_ATTEMPTS + (d?.grants?.length || 0));

export async function attemptsInfo(uid: string, courseId: string, lessonId: string) {
    const [used, r] = await Promise.all([countSubmissions(uid, courseId, lessonId), retakeRef(uid, lessonId).get()]);
    const grants = ((r.exists ? r.data()?.grants : null) || []) as RetakeGrant[];
    const allowed = allowedFrom({ grants });
    return { used, allowed, canStart: used < allowed, grant: used >= BASE_ATTEMPTS && used < allowed ? grants[used - BASE_ATTEMPTS] || null : null };
}
export const MAX_TAB_SWITCHES = 3;
/** network grace after the deadline for the last autosave / submit */
export const GRACE_MS = 20_000;
/** a device that hasn't pinged for this long is considered gone */
export const LOCK_STALE_MS = 40_000;
/** paste heuristics: a jump of more than PASTE_MIN_CHARS faster than PASTE_RATE chars/sec */
const PASTE_MIN_CHARS = 60;
const PASTE_RATE = 10;

export type Attempt = {
    student_id: string;
    student_name: string;
    course_id: string;
    lesson_id: string;
    instructor_id: string;
    type: string;
    status: "in_progress" | "submitted";
    started_at: number;
    ends_at: number;
    session_id: string;
    last_contact: number;
    answers: Record<string, any>;
    visited: string[];
    tab_switches: number;
    /** per essay question: keys typed, pastes refused, and times a script (not a person) tried to fill the box */
    typing: Record<string, { keys: number; blocked: number; script?: number }>;
    /** developer tools shortcuts pressed during the exam */
    devtools?: number;
    flags: Record<string, { jumps: number; max_jump: number; max_rate: number }>;
    takeovers: number;
    attempt_no: number;
};

export const attemptRef = (uid: string, lessonId: string) => adminDb.collection("exam_attempts").doc(`${uid}_${lessonId}`);

/**
 * The exam this student is sitting right now, if any. Until it is handed in or its time is over, lessons, videos and
 * files stay closed for them everywhere: another tab, another browser, another device. Homework doesn't close anything.
 */
export async function runningExam(user: { uid: string; role: string }): Promise<Attempt | null> {
    if (user.role !== "student") return null;
    const snap = await adminDb.collection("exam_attempts").where("student_id", "==", user.uid).where("status", "==", "in_progress").get();
    return snap.docs.map((d) => d.data() as Attempt).find((a) => a.type === "exam" && Date.now() <= a.ends_at + GRACE_MS) || null;
}
export const EXAM_RUNNING = { error: "عندك امتحان شغال دلوقتي. سلّمه الأول، والدروس هتفتح تاني.", examRunning: true };

export async function loadLesson(courseId: string, lessonId: string) {
    const [courseSnap, contentSnap] = await adminDb.getAll(adminDb.collection("courses").doc(courseId), contentRef(courseId));
    if (!courseSnap.exists) return null;
    const course = withContent(courseSnap.data()!, contentSnap.data() || {});
    for (const mod of course.modules || []) for (const l of mod.lessons || []) if (String(l.id) === String(lessonId)) return { course, lesson: l };
    return null;
}

export async function countSubmissions(uid: string, courseId: string, lessonId: string) {
    const snap = await adminDb.collection("submissions").where("student_id", "==", uid).where("course_id", "==", courseId).where("lesson_id", "==", lessonId).get();
    return snap.size;
}

/** Track how answers grow between server contacts; huge instant jumps = pasted/injected text. */
export function integrityUpdate(a: Attempt, patch: Record<string, any>, now: number) {
    const dt = Math.max(0.5, (now - (a.last_contact || a.started_at)) / 1000);
    const flags = { ...(a.flags || {}) };
    for (const [qid, val] of Object.entries(patch)) {
        if (typeof val !== "string") continue;
        // equations are built in their own popup (and can't be pasted), so only typed text is measured
        const before = typeof a.answers?.[qid] === "string" ? plainText(a.answers[qid]).length : 0;
        const delta = plainText(val).length - before;
        if (delta <= 0) continue;
        const rate = delta / dt;
        const f = flags[qid] || { jumps: 0, max_jump: 0, max_rate: 0 };
        if (delta >= PASTE_MIN_CHARS && rate > PASTE_RATE) f.jumps += 1;
        f.max_jump = Math.max(f.max_jump, delta);
        f.max_rate = Math.max(f.max_rate, Math.round(rate * 10) / 10);
        flags[qid] = f;
    }
    return flags;
}

/** Grade the stored answers and write the submission. Idempotent: only an in_progress attempt is finalized. */
export async function finalizeAttempt(uid: string, lessonId: string, reason: "submit" | "timeout" | "tabs", request?: Request) {
    const ref = attemptRef(uid, lessonId);
    const pre = await ref.get();
    if (!pre.exists) return null;
    const a0 = pre.data() as Attempt;
    if (a0.status !== "in_progress") return { already: true as const };

    const found = await loadLesson(a0.course_id, lessonId);
    const questions: any[] = found?.lesson?.questions || [];
    const privSnap = await adminDb.doc(`courses/${a0.course_id}/private/exam_answers`).get();
    const lessonAnswers = (privSnap.exists ? privSnap.data() : {})?.[String(lessonId)] || {};

    const result = await adminDb.runTransaction(async (t) => {
        const snap = await t.get(ref);
        const a = snap.data() as Attempt;
        if (!a || a.status !== "in_progress") return null;
        const answers = a.answers || {};
        let full = 0, earned = 0, mcqT = 0, mcqE = 0, essay = false;
        const suspicious: Record<string, any> = {};
        for (const q of questions) {
            const pts = Number(q.points) || 1;
            full += pts;
            if (q.type === "essay") {
                essay = true;
                const ans = typeof answers[q.id] === "string" ? plainText(answers[q.id]) : "";
                const f = a.flags?.[q.id];
                const ty = a.typing?.[q.id];
                const typedTooLittle = ans.length > 40 && (ty?.keys ?? 0) < ans.length * 0.5;
                if ((f && f.jumps > 0) || typedTooLittle || (ty?.blocked ?? 0) > 0 || (ty?.script ?? 0) > 0) {
                    suspicious[q.id] = { jumps: f?.jumps ?? 0, max_jump: f?.max_jump ?? 0, max_rate: f?.max_rate ?? 0, keys: ty?.keys ?? 0, length: ans.length, blocked_pastes: ty?.blocked ?? 0, script: ty?.script ?? 0, typed_too_little: typedTooLittle };
                }
            } else {
                mcqT += pts;
                const correct = lessonAnswers[String(q.id)] ?? q.correctAnswer;
                if (correct !== undefined && answers[q.id] === correct) {
                    mcqE += pts;
                    earned += pts;
                }
            }
        }
        const score = essay ? (mcqT > 0 ? Math.round((mcqE / mcqT) * 100) : 100) : full > 0 ? Math.round((earned / full) * 100) : 0;

        const subRefs = Array.from({ length: MAX_ATTEMPTS }, (_, i) => adminDb.collection("submissions").doc(`${uid}_${lessonId}_${i + 1}`));
        const [subSnaps, rSnap] = await Promise.all([Promise.all(subRefs.map((r) => t.get(r))), t.get(retakeRef(uid, lessonId))]);
        const grants = ((rSnap.exists ? rSnap.data()?.grants : null) || []) as RetakeGrant[];
        const found = subSnaps.findIndex((s) => !s.exists);
        const idx = found !== -1 && found < allowedFrom({ grants }) ? found : -1;
        const grant = idx >= BASE_ATTEMPTS ? grants[idx - BASE_ATTEMPTS] || null : null;
        const nowIso = new Date().toISOString();
        if (idx === -1) {
            t.update(ref, { status: "submitted", submitted_at: Date.now(), end_reason: "max_attempts" });
            return { score, needs_grading: essay, attempt: MAX_ATTEMPTS, maxed: true, submissionId: null as string | null, a };
        }
        t.set(subRefs[idx], {
            id: subRefs[idx].id,
            student_id: uid,
            student_name: a.student_name,
            course_id: a.course_id,
            instructor_id: a.instructor_id,
            lesson_id: lessonId,
            attempt: idx + 1,
            retake: grant ? { granted_by: grant.by, granted_by_name: grant.by_name, granted_by_role: (grant as any).role || "instructor", reason: grant.reason, granted_at: grant.at } : null,
            type: a.type || "exam",
            score,
            answers,
            // photo answers (paths) per essay question
            answer_images: (a as any).images && Object.keys((a as any).images).length ? (a as any).images : null,
            needs_grading: essay,
            end_reason: reason,
            tab_switches: a.tab_switches || 0,
            devtools: a.devtools || 0,
            started_at: new Date(a.started_at).toISOString(),
            suspicious_paste: Object.keys(suspicious).length ? suspicious : null,
            submitted_at: nowIso,
            created_at: nowIso,
        });
        t.update(ref, { status: "submitted", submitted_at: Date.now(), end_reason: reason, submission_id: subRefs[idx].id });
        return { score, needs_grading: essay, attempt: idx + 1, maxed: false, submissionId: subRefs[idx].id, a, suspicious };
    });
    if (!result) return { already: true as const };

    const reasonAr = reason === "timeout" ? " (انتهى الوقت وتم التسليم تلقائياً)" : reason === "tabs" ? " (تم الإنهاء بسبب الخروج من الصفحة 3 مرات)" : "";
    await logServerActivity(
        {
            action: "exam_submitted",
            category: "course",
            title: "تسليم اختبار",
            description: `قام ${result.a.student_name} بتسليم ${result.a.type === "assignment" ? "واجب" : "اختبار"} (المحاولة رقم ${result.attempt}${result.attempt > 1 ? " بإذن المدرس" : ""}) — الدرجة ${result.score}%${reasonAr}${result.suspicious && Object.keys(result.suspicious).length ? " ⚠️ مشتبه في لصق إجابات مقالية" : ""}`,
            status: "success",
            user_id: uid,
            user_name: result.a.student_name,
            user_role: "student",
            target_user_id: result.a.instructor_id,
            metadata: { course_id: result.a.course_id, lesson_id: String(lessonId), submission_id: result.submissionId, score: result.score, attempt: result.attempt, reason },
        },
        request,
    );
    return { already: false as const, score: result.score, needs_grading: result.needs_grading, attempt: result.attempt, maxed: result.maxed };
}
