import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase/admin";
import { getActiveServerAuth, type ServerUser } from "@/lib/server-auth";
import { hasDepartment, resolveTeacher } from "@/lib/teacher-auth";
import { hasPermission } from "@/lib/permissions";
import { checkRateLimitAsync } from "@/lib/rate-limiter";
import { studentOnVpn, VPN_ON } from "@/lib/vpn";
import { EXAM_RUNNING, loadLesson, runningExam } from "@/lib/exam-attempts";

/**
 * In-video questions. Correct options live in courses/{id}/private/video_answers (never sent to the client).
 * Progress: video_question_progress/{uid}_{lessonId} { solved: {qid: ms}, wrong: {qid: count} }
 *  GET  ?courseId&lessonId            -> { questions, solved: string[] } (only for people in the course)
 *  POST { courseId, lessonId, questionId, answer } -> { correct, solved }
 */
const ID = /^[\w-]{1,80}$/;

async function canWatch(user: ServerUser, courseId: string) {
    const { uid, role } = user;
    const course = await adminDb.doc(`courses/${courseId}`).get();
    if (!course.exists) return null;
    if (hasPermission(role, "courses.review") || course.data()?.instructor_id === uid) return course;
    if (role === "teacher_assistant") {
        const team = await resolveTeacher(user);
        return team && hasDepartment(team, "content") && course.data()?.instructor_id === team.uid ? course : null;
    }
    const enr = await adminDb.collection("enrollments").doc(`${uid}_${courseId}`).get();
    return enr.exists && enr.data()?.status === "active" ? course : null;
}

const videoQuestions = async (courseId: string, lessonId: string): Promise<any[]> =>
    ((await loadLesson(courseId, lessonId))?.lesson.video_questions || []).map(({ correct, ...q }: any) => q);

export async function GET(request: Request) {
    const user = await getActiveServerAuth(request);
    if (!user) return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
    const { searchParams } = new URL(request.url);
    const courseId = searchParams.get("courseId") || "";
    const lessonId = searchParams.get("lessonId") || "";
    if (!ID.test(courseId) || !ID.test(lessonId)) return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
    if (!(await canWatch(user, courseId))) return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
    if (studentOnVpn(request, user)) return NextResponse.json(VPN_ON, { status: 403 });
    if (await runningExam(user)) return NextResponse.json(EXAM_RUNNING, { status: 423 });
    const [p, questions] = await Promise.all([adminDb.doc(`video_question_progress/${user.uid}_${lessonId}`).get(), videoQuestions(courseId, lessonId)]);
    return NextResponse.json({ questions, solved: Object.keys(p.data()?.solved || {}) });
}

export async function POST(request: Request) {
    const user = await getActiveServerAuth(request);
    if (!user) return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
    // throttle guessing (an answer every ~2s at most)
    if (!(await checkRateLimitAsync(`vq_${user.uid}`, 30, 60)).success) {
        return NextResponse.json({ error: "استنى شوية وحاول تاني" }, { status: 429 });
    }
    const body = await request.json().catch(() => ({}));
    const courseId = String(body?.courseId || "");
    const lessonId = String(body?.lessonId || "");
    const qid = String(body?.questionId || "");
    const answer = Number(body?.answer);
    if (!ID.test(courseId) || !ID.test(lessonId) || !ID.test(qid) || !Number.isInteger(answer)) {
        return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
    }
    const course = await canWatch(user, courseId);
    if (!course) return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
    if (!(await videoQuestions(courseId, lessonId)).some((q) => q.id === qid)) return NextResponse.json({ error: "السؤال غير موجود" }, { status: 404 });

    const va = (await adminDb.doc(`courses/${courseId}/private/video_answers`).get()).data() || {};
    const correctIdx = va?.[lessonId]?.[qid];
    const correct = typeof correctIdx === "number" && correctIdx === answer;

    const ref = adminDb.doc(`video_question_progress/${user.uid}_${lessonId}`);
    const prev = (await ref.get()).data() || {};
    const solved = { ...(prev.solved || {}) };
    const wrong = { ...(prev.wrong || {}) };
    if (correct) solved[qid] = solved[qid] || Date.now();
    else wrong[qid] = (wrong[qid] || 0) + 1;
    await ref.set({ student_id: user.uid, course_id: courseId, lesson_id: lessonId, solved, wrong, updated_at: Date.now() }, { merge: true });

    return NextResponse.json({ correct, solved: Object.keys(solved) });
}
