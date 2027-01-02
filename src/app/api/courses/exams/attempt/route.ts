import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { getServerAuth, logRouteFailure } from "@/lib/server-auth";
import { adminDb } from "@/lib/firebase/admin";
import {
    GRACE_MS,
    LOCK_STALE_MS,
    MAX_TAB_SWITCHES,
    attemptRef,
    attemptsInfo,
    finalizeAttempt,
    integrityUpdate,
    loadLesson,
    runningExam,
    type Attempt,
} from "@/lib/exam-attempts";
import { questionsForStudent } from "@/lib/course-content";
import { studentOnVpn, VPN_ON } from "@/lib/vpn";

const ID = /^[\w-]{1,80}$/;
const MAX_ANSWER_LEN = 8000;

function clientState(a: Attempt, now: number) {
    return {
        status: a.status,
        endsAt: a.ends_at,
        serverNow: now,
        answers: a.answers || {},
        images: (a as any).images || {},
        visited: a.visited || [],
        tabSwitches: a.tab_switches || 0,
        maxTabSwitches: MAX_TAB_SWITCHES,
    };
}

/**
 * POST /api/courses/exams/attempt
 *  { action: "peek" | "start" | "save" | "tab" | "submit", courseId, lessonId, sessionId?, force?, answers?, visited?, typing? }
 * The deadline is fixed by the server at start and keeps running whatever the client does.
 * One device at a time: every call must carry the session id issued at start; a takeover revokes the old one.
 */
export async function POST(request: Request) {
    const user = await getServerAuth(request);
    if (!user || user.status === "blocked" || user.status === "suspended") {
        return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
    }
    try {
        const body = await request.json().catch(() => ({}));
        const { action, courseId, lessonId, sessionId, force } = body || {};
        if (!ID.test(String(courseId || "")) || !ID.test(String(lessonId || ""))) {
            return NextResponse.json({ error: "بيانات الاختبار غير صالحة" }, { status: 400 });
        }
        const uid = user.uid;
        const ref = attemptRef(uid, String(lessonId));
        const now = Date.now();

        const enr = await adminDb.collection("enrollments").doc(`${uid}_${courseId}`).get();
        if (!enr.exists || enr.data()?.status !== "active") {
            return NextResponse.json({ error: "اشتراكك في الكورس غير نشط" }, { status: 403 });
        }

        let snap = await ref.get();
        let a = snap.exists ? (snap.data() as Attempt) : null;
        if (a && a.course_id !== courseId) return NextResponse.json({ error: "بيانات غير متطابقة" }, { status: 400 });

        // Deadline passed while nobody was looking → submit what was saved.
        if (a && a.status === "in_progress" && now > a.ends_at + GRACE_MS) {
            const r = await finalizeAttempt(uid, String(lessonId), "timeout", request);
            return NextResponse.json({ finished: true, reason: "timeout", result: r });
        }

        if (action === "peek") {
            if (!a || a.status !== "in_progress") {
                return NextResponse.json({ inProgress: false, attempts: await attemptsInfo(uid, String(courseId), String(lessonId)) });
            }
            return NextResponse.json({ inProgress: true, endsAt: a.ends_at, serverNow: now });
        }

        // The student's latest submitted attempt (so the result never depends on the page finding it itself)
        if (action === "result") {
            if (a?.status === "in_progress") return NextResponse.json({ submission: null });
            const subs = await adminDb.collection("submissions").where("student_id", "==", uid).where("course_id", "==", courseId).where("lesson_id", "==", String(lessonId)).get();
            const latest = subs.docs.map((d) => d.data()).sort((x, y) => (y.attempt || 1) - (x.attempt || 1))[0] || null;
            return NextResponse.json({ submission: latest });
        }

        // After submitting: the questions and the answer key of this exam only, for the review page.
        // Never while an attempt is running, nor while a granted retake is waiting to be used.
        if (action === "review" || action === "start") {
            // saving and handing in are never refused, so nobody loses an exam because of this
            if (studentOnVpn(request, user)) return NextResponse.json(VPN_ON, { status: 403 });
            // one exam at a time: no second exam, and no old answers, while another one is running
            const other = await runningExam(user);
            if (other && other.lesson_id !== String(lessonId)) return NextResponse.json({ error: "عندك امتحان تاني شغال. سلّمه الأول." }, { status: 409 });
        }
        if (action === "review") {
            if (a?.status === "in_progress") return NextResponse.json({ error: "الامتحان لسه شغال" }, { status: 409 });
            const subs = await adminDb.collection("submissions").where("student_id", "==", uid).where("course_id", "==", courseId).where("lesson_id", "==", String(lessonId)).limit(1).get();
            if (subs.empty) return NextResponse.json({ error: "لسه مسلمتش الامتحان" }, { status: 403 });
            if ((await attemptsInfo(uid, String(courseId), String(lessonId))).canStart) return NextResponse.json({ retake: true });
            const [priv, found] = await Promise.all([adminDb.doc(`courses/${courseId}/private/exam_answers`).get(), loadLesson(String(courseId), String(lessonId))]);
            const key = ((priv.exists ? priv.data() : {}) || {})[String(lessonId)] || {};
            return NextResponse.json({ correct: key, questions: questionsForStudent(found?.lesson) });
        }

        if (action === "start") {
            if (a && a.status === "in_progress") {
                const lockAlive = now - (a.last_contact || 0) < LOCK_STALE_MS;
                const mine = typeof sessionId === "string" && sessionId === a.session_id;
                if (!mine && lockAlive && !force) {
                    return NextResponse.json({ busy: true, error: "الامتحان مفتوح دلوقتي على جهاز تاني" }, { status: 409 });
                }
                const sid = mine ? a.session_id : randomUUID();
                await ref.update({ session_id: sid, last_contact: now, ...(mine ? {} : { takeovers: (a.takeovers || 0) + 1 }) });
                return NextResponse.json({ sessionId: sid, resumed: true, questions: questionsForStudent((await loadLesson(String(courseId), String(lessonId)))?.lesson), ...clientState(a, now) });
            }
            const found = await loadLesson(String(courseId), String(lessonId));
            if (!found || (found.lesson.type !== "exam" && found.lesson.type !== "assignment")) {
                return NextResponse.json({ error: "الاختبار غير موجود" }, { status: 404 });
            }
            const { used, canStart } = await attemptsInfo(uid, String(courseId), String(lessonId));
            if (!canStart) {
                return NextResponse.json({ error: "انت امتحنت الامتحان ده قبل كده ونتيجتك محفوظة. لو حصل ظرف كلّم الدعم من زرار المحادثة واطلب إعادة." }, { status: 400 });
            }
            const minutes = Math.min(600, Math.max(1, parseInt(found.lesson.duration) || 30));
            const sid = randomUUID();
            const fresh: Attempt = {
                student_id: uid,
                student_name: user.profile?.full_name || user.email || "طالب",
                course_id: String(courseId),
                lesson_id: String(lessonId),
                instructor_id: found.course.instructor_id,
                type: found.lesson.type,
                status: "in_progress",
                started_at: now,
                ends_at: now + minutes * 60_000,
                session_id: sid,
                last_contact: now,
                answers: {},
                visited: [],
                tab_switches: 0,
                typing: {},
                flags: {},
                takeovers: 0,
                attempt_no: used + 1,
            };
            // create() fails if two devices race to start at the same moment
            try {
                await ref.create(fresh);
            } catch {
                snap = await ref.get();
                a = snap.data() as Attempt;
                if (a?.status === "submitted") {
                    await ref.set(fresh);
                } else {
                    return NextResponse.json({ busy: true, error: "الامتحان مفتوح دلوقتي على جهاز تاني" }, { status: 409 });
                }
            }
            return NextResponse.json({ sessionId: sid, resumed: false, questions: questionsForStudent(found.lesson), ...clientState(fresh, now) });
        }

        // everything below needs a live attempt owned by this device
        if (!a || a.status !== "in_progress") return NextResponse.json({ finished: true, reason: "not_running" });
        if (sessionId !== a.session_id) {
            return NextResponse.json({ takenOver: true, error: "الامتحان اتفتح على جهاز تاني، فاتقفل هنا" }, { status: 409 });
        }

        if (action === "save" || action === "submit" || action === "tab") {
            const update: Record<string, any> = { last_contact: now };
            const patch: Record<string, any> = {};
            if (now <= a.ends_at + GRACE_MS && body.answers && typeof body.answers === "object") {
                for (const [qid, val] of Object.entries(body.answers as Record<string, unknown>).slice(0, 300)) {
                    if (!ID.test(qid)) continue;
                    if (typeof val === "number" && Number.isInteger(val) && val >= 0 && val < 50) patch[qid] = val;
                    else if (typeof val === "string") patch[qid] = val.slice(0, MAX_ANSWER_LEN);
                }
                if (Object.keys(patch).length) {
                    update.flags = integrityUpdate(a, patch, now);
                    for (const [qid, val] of Object.entries(patch)) update[`answers.${qid}`] = val;
                }
            }
            if (Array.isArray(body.visited)) update.visited = Array.from(new Set([...(a.visited || []), ...body.visited.filter((x: unknown) => ID.test(String(x))).map(String)])).slice(0, 300);
            if (body.typing && typeof body.typing === "object") {
                for (const [qid, t] of Object.entries(body.typing as Record<string, any>).slice(0, 300)) {
                    if (!ID.test(qid)) continue;
                    const old = a.typing?.[qid];
                    const prev = { keys: old?.keys || 0, blocked: old?.blocked || 0, script: old?.script || 0 };
                    // counters only ever grow, the client sends deltas
                    update[`typing.${qid}`] = { keys: prev.keys + Math.max(0, Math.min(5000, Number(t?.keys) || 0)), blocked: prev.blocked + Math.max(0, Math.min(50, Number(t?.blocked) || 0)), script: prev.script + Math.max(0, Math.min(50, Number(t?.script) || 0)) };
                }
            }
            const tools = Math.max(0, Math.min(20, Math.floor(Number(body.devtools) || 0)));
            if (tools) update.devtools = Math.min(99, (a.devtools || 0) + tools);
            if (action === "tab") update.tab_switches = (a.tab_switches || 0) + 1;
            await ref.update(update);

            if (action === "tab" && update.tab_switches >= MAX_TAB_SWITCHES) {
                const r = await finalizeAttempt(uid, String(lessonId), "tabs", request);
                return NextResponse.json({ finished: true, reason: "tabs", result: r, tabSwitches: update.tab_switches });
            }
            if (action === "submit") {
                const r = await finalizeAttempt(uid, String(lessonId), now > a.ends_at ? "timeout" : "submit", request);
                return NextResponse.json({ finished: true, reason: "submit", result: r });
            }
            return NextResponse.json({ ok: true, serverNow: now, endsAt: a.ends_at, tabSwitches: update.tab_switches ?? a.tab_switches ?? 0 });
        }
        return NextResponse.json({ error: "إجراء غير معروف" }, { status: 400 });
    } catch (err: any) {
        console.error("exam attempt error:", err);
        await logRouteFailure(request, { action: "exam_attempt_failed", category: "course", title: "خطأ في الامتحان", description: "تعذر تنفيذ طلب الامتحان", error: err, user });
        return NextResponse.json({ error: "حصل خطأ، حاول تاني" }, { status: 500 });
    }
}
