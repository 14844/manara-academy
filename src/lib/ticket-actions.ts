import { adminDb } from "@/lib/firebase/admin";
import { logServerActivity } from "@/lib/server-activity-logger";
import { addEvent, appendChat, chats, supportTeam, tickets } from "@/lib/support-tickets";
import { grantRetake } from "@/lib/retakes";

/**
 * Ticket actions shared by platform support (/api/admin/tickets/:id) and teachers (/api/instructor/requests/:id).
 *
 * Ownership: exactly one person holds a ticket (assignee). Platform support can transfer a ticket about a course
 * to that course's teacher (owner = "instructor", assignee = the teacher). The teacher answers in the same chat,
 * closes it, grants a retake, or sends it back to platform support. If the teacher hasn't answered within
 * INSTRUCTOR_SLA_MS the ticket shows up again for platform support, who can take it back.
 */
export const INSTRUCTOR_SLA_MS = 24 * 60 * 60 * 1000;

export type Side = "platform" | "instructor";
export type Actor = { uid: string; name: string; role: string; side: Side };
type Result = { status: number; body: any };
const ok = (body: any = { ok: true }): Result => ({ status: 200, body });
const err = (status: number, error: string): Result => ({ status, body: { error } });
const clean = (v: unknown, max: number) => String(v || "").replace(/[<>]/g, "").trim().slice(0, max);
const ID = /^[\w-]{1,80}$/;

export function isOverdue(t: any, now = Date.now()) {
    return t?.owner === "instructor" && t.status !== "closed" && !t.instructor_first_reply_at && now > (t.instructor_due_at || Infinity);
}

/** Who can open a ticket. Admin: all. Support: unassigned, their own, ones they transferred, and overdue teacher tickets. Teacher: theirs. */
export function canSee(t: any, a: Actor) {
    if (a.side === "instructor") return t.instructor_id === a.uid;
    if (a.role === "admin") return true;
    if (t.assignee_id === a.uid || t.transferred_by === a.uid || isOverdue(t)) return true;
    return !t.assignee_id && t.status === "open";
}

async function lessonTitles(courseIds: string[]) {
    const map: Record<string, { title: string; lessons: Record<string, string>; instructor_id: string; instructor_name?: string }> = {};
    const uniq = [...new Set(courseIds)].filter((c) => ID.test(c)).slice(0, 30);
    const snaps = await Promise.all(uniq.map((c) => adminDb.collection("courses").doc(c).get()));
    for (const s of snaps) {
        if (!s.exists) continue;
        const d = s.data()!;
        const lessons: Record<string, string> = {};
        for (const m of d.modules || []) for (const l of m.lessons || []) lessons[String(l.id)] = l.title;
        map[s.id] = { title: d.title || s.id, lessons, instructor_id: d.instructor_id, instructor_name: d.instructor_name };
    }
    return map;
}

export async function ticketDetail(id: string, a: Actor): Promise<Result> {
    const s = await tickets().doc(id).get();
    if (!s.exists) return err(404, "غير موجود");
    const t = s.data()!;
    if (!canSee(t, a)) return err(403, a.side === "instructor" ? "الطلب ده مش ليك" : "التذكرة دي مع حد تاني من الفريق");
    const [chat, ev] = await Promise.all([t.chat_key ? chats().doc(t.chat_key).get() : null, s.ref.collection("events").orderBy("at", "asc").limit(300).get()]);

    // the student's courses (for transfer) and submitted exams (for retakes)
    let student_courses: any[] = [];
    let student_exams: any[] = [];
    if (t.user_id) {
        const [enr, subs] = await Promise.all([
            a.side === "platform" ? adminDb.collection("enrollments").where("student_id", "==", t.user_id).limit(50).get() : null,
            adminDb.collection("submissions").where("student_id", "==", t.user_id).limit(200).get(),
        ]);
        const subRows = subs.docs.map((d) => d.data()).filter((x) => a.side === "platform" || x.course_id === t.course_id);
        const info = await lessonTitles([...(enr?.docs.map((d) => String(d.data().course_id)) || []), ...subRows.map((x) => String(x.course_id))]);
        student_courses = (enr?.docs || []).map((d) => ({ course_id: d.data().course_id, title: info[d.data().course_id]?.title || d.data().course_id, status: d.data().status }));
        const latest: Record<string, any> = {};
        for (const x of subRows) {
            const k = `${x.course_id}_${x.lesson_id}`;
            if (!latest[k] || (x.attempt || 1) > (latest[k].attempt || 1)) latest[k] = x;
        }
        student_exams = Object.values(latest).map((x: any) => ({
            course_id: x.course_id,
            lesson_id: String(x.lesson_id),
            course_title: info[x.course_id]?.title || x.course_id,
            title: info[x.course_id]?.lessons[String(x.lesson_id)] || "امتحان",
            score: x.score,
            attempt: x.attempt || 1,
            needs_grading: !!x.needs_grading,
        }));
    }
    return ok({
        ticket: { id: s.id, ...t, overdue: isOverdue(t) },
        messages: chat?.data()?.messages || [],
        events: ev.docs.map((d) => ({ id: d.id, ...d.data() })),
        me: a.uid,
        side: a.side,
        isAdmin: a.role === "admin",
        team: a.role === "admin" && a.side === "platform" ? await supportTeam() : undefined,
        student_courses,
        student_exams,
    });
}

export async function ticketAction(id: string, a: Actor, body: any, request?: Request): Promise<Result> {
    const action = String(body?.action || "");
    const text = clean(body?.text, 2000);
    const publicText = clean(body?.publicText, 300);
    const ref = tickets().doc(id);
    const now = Date.now();
    const team = a.side === "instructor" ? "instructor" : "platform";

    const snap = await ref.get();
    if (!snap.exists) return err(404, "غير موجود");
    let t = snap.data()!;
    if (!canSee(t, a)) return err(403, "مش مسموحلك بالتذكرة دي");
    if (t.status === "closed") return err(400, "التذكرة مقفولة");
    let title = "";
    const allowedHere: Record<Side, string[]> = {
        platform: ["take", "assign", "takeback", "message", "note", "close", "transfer", "retake"],
        instructor: ["message", "note", "close", "return", "retake"],
    };
    if (!allowedHere[a.side].includes(action)) return err(400, "إجراء غير معروف");

    if (action === "take" || action === "assign" || action === "takeback") {
        let target = { uid: a.uid, name: a.name };
        if (action === "assign") {
            if (a.role !== "admin") return err(403, "التوزيع لصاحب المنصة بس");
            const member = (await supportTeam()).find((m) => m.uid === String(body?.to || ""));
            if (!member) return err(400, "العضو ده مش في فريق الدعم");
            target = { uid: member.uid, name: member.name };
        }
        try {
            t = await adminDb.runTransaction(async (tx) => {
                const d = (await tx.get(ref)).data();
                if (!d) throw new Error("NOT_FOUND");
                if (d.status === "closed") throw new Error("CLOSED");
                if (d.assignee_id === target.uid && d.owner !== "instructor") throw new Error("SAME");
                if (action === "take" && d.assignee_id) throw new Error(`TAKEN:${d.assignee_name}`);
                if (action === "takeback" && !(d.owner === "instructor" && (isOverdue(d, now) || a.role === "admin"))) throw new Error("NOT_OVERDUE");
                if (action === "assign" && d.owner === "instructor") throw new Error("WITH_TEACHER");
                tx.update(ref, { status: "in_progress", owner: "platform", assignee_id: target.uid, assignee_name: target.name, assigned_at: now, assigned_by_name: action === "assign" ? a.name : null, updated_at: now });
                return d;
            });
        } catch (e: any) {
            const m = String(e?.message || "");
            if (m.startsWith("TAKEN:")) return err(409, `${m.slice(6)} ماسك التذكرة دي، ومحدش غيره يقدر يشتغل عليها`);
            if (m === "SAME") return ok();
            if (m === "CLOSED") return err(400, "التذكرة مقفولة");
            if (m === "NOT_OVERDUE") return err(400, "المدرس لسه في المهلة بتاعته (24 ساعة)");
            if (m === "WITH_TEACHER") return err(400, "التذكرة مع المدرس. استخدم (رجّعها للمنصة) الأول");
            return err(404, "غير موجود");
        }
        const evText =
            action === "take"
                ? "استلم التذكرة"
                : action === "takeback"
                  ? `رجّعها من ${t.instructor_name || "المدرس"} لدعم المنصة${isOverdue(t, now) ? " (المدرس ما ردش في المهلة)" : ""}`
                  : t.assignee_id
                    ? `صاحب المنصة نقلها من ${t.assignee_name} إلى ${target.name}`
                    : `صاحب المنصة حوّلها لـ ${target.name}`;
        await addEvent(id, { type: action === "takeback" ? "takeback" : "assigned", text: evText, by: a.uid, by_name: a.name, meta: { to: target.uid, to_name: target.name } });
        if (t.chat_key) await appendChat(t.chat_key, [{ role: "system", text: `👋 معاك ${target.name} من فريق دعم المنصة، وهيكمل معاك في نفس المحادثة.` }], { agent_name: target.name, teacher_name: null });
        title = action === "take" ? `استلام تذكرة #${t.number}` : action === "takeback" ? `استرجاع تذكرة #${t.number} من المدرس` : `تحويل تذكرة #${t.number} إلى ${target.name}`;
    } else {
        // everything else: only the person holding the ticket (admin may also grant a retake)
        const holder = t.assignee_id === a.uid && (a.side === "instructor" ? t.owner === "instructor" : t.owner !== "instructor");
        if (!holder && !(action === "retake" && a.role === "admin" && a.side === "platform")) {
            return err(403, t.assignee_id ? `${t.assignee_name} هو اللي ماسك التذكرة` : "استلم التذكرة الأول");
        }

        if (action === "message") {
            if (!text) return err(400, "اكتب الرسالة");
            if (t.chat_key) await appendChat(t.chat_key, [{ role: "agent", text, by_name: a.name, by_team: team } as any], { agent_name: a.name });
            // first reply speed: per support member, measured from when they got the ticket
            const firstOfMember = a.side === "platform" && !(t.agent_reply || {})[a.uid];
            await ref.update({
                updated_at: now,
                last_agent_at: now,
                ...(a.side === "instructor" && !t.instructor_first_reply_at ? { instructor_first_reply_at: now } : {}),
                ...(firstOfMember ? { [`agent_reply.${a.uid}`]: Math.max(0, now - (t.assigned_at || t.created_at || now)) } : {}),
                ...(a.side === "platform" && !t.first_agent_reply_at ? { first_agent_reply_at: now } : {}),
            });
            title = `رد ${a.side === "instructor" ? "المدرس" : "الدعم"} على تذكرة #${t.number}`;
        } else if (action === "note") {
            if (text.length < 2) return err(400, "اكتب الملاحظة");
            await addEvent(id, { type: "note", text, by: a.uid, by_name: a.name, meta: { team } });
            await ref.update({ updated_at: now });
            title = `ملاحظة داخلية على تذكرة #${t.number}`;
        } else if (action === "close") {
            const outcome = body?.outcome === "unsolved" ? "unsolved" : "solved";
            if (text.length < 5) return err(400, "اكتب اللي حصل باختصار (للسجل)");
            await ref.update({ status: "closed", outcome, resolution: text, resolution_public: publicText || null, closed_at: now, closed_by: a.uid, closed_by_name: a.name, closed_by_side: a.side, updated_at: now });
            if (t.chat_key) {
                const msg =
                    outcome === "solved"
                        ? `✅ شكوتك رقم #${t.number} اتحلت${publicText ? `: ${publicText}` : "."}\n\nالمحادثة دي خلصت. لو عندك أي مشكلة تانية ابدأ محادثة جديدة.`
                        : `شكوتك رقم #${t.number} اتقفلت${publicText ? `: ${publicText}` : "."}\n\nالمحادثة دي خلصت. لو محتاج حاجة تانية ابدأ محادثة جديدة.`;
                await appendChat(t.chat_key, [{ role: "system", text: msg }], { state: "closed" });
            }
            await addEvent(id, { type: "closed", text, by: a.uid, by_name: a.name, meta: { outcome, side: a.side, ...(publicText ? { public: publicText } : {}) } });
            title = `قفل تذكرة #${t.number} (${outcome === "solved" ? "اتحلت" : "متحلتش"})`;
        } else if (action === "transfer") {
            const courseId = String(body?.courseId || "");
            if (!t.user_id) return err(400, "العميل زائر ومش مسجل، فمينفعش نحوّلها لمدرس");
            if (!ID.test(courseId)) return err(400, "اختار الكورس");
            const [course, enr] = await Promise.all([adminDb.collection("courses").doc(courseId).get(), adminDb.collection("enrollments").doc(`${t.user_id}_${courseId}`).get()]);
            if (!course.exists) return err(404, "الكورس مش موجود");
            if (!enr.exists) return err(400, "الطالب مش مشترك في الكورس ده");
            const c = course.data()!;
            const teacher = await adminDb.collection("profiles").doc(c.instructor_id).get();
            const tName = teacher.data()?.full_name || c.instructor_name || "المدرس";
            await ref.update({
                owner: "instructor",
                status: "in_progress",
                instructor_id: c.instructor_id,
                instructor_name: tName,
                course_id: courseId,
                course_title: c.title || courseId,
                assignee_id: c.instructor_id,
                assignee_name: tName,
                assigned_at: now,
                transferred_at: now,
                transferred_by: a.uid,
                transferred_by_name: a.name,
                transfer_note: text || null,
                instructor_due_at: now + INSTRUCTOR_SLA_MS,
                instructor_first_reply_at: null,
                updated_at: now,
            });
            if (t.chat_key) {
                await appendChat(
                    t.chat_key,
                    [{ role: "system", text: `📌 إحنا دعم المنصة: شكوتك تخص كورس "${c.title || ""}"، فحوّلناها لمستر ${tName} وهيرد عليك هنا في نفس المحادثة. إحنا متابعين معاك لحد ما تتحل.` }],
                    { agent_name: null, teacher_name: tName },
                );
            }
            await addEvent(id, { type: "transferred", text: `حوّلها لمستر ${tName} (${c.title || courseId})${text ? ` — ${text}` : ""}`, by: a.uid, by_name: a.name, meta: { instructor_id: c.instructor_id, course_id: courseId } });
            await logServerActivity({ action: "support_ticket_transferred", category: "ai_support", title: `طلب دعم جديد من المنصة #${t.number}`, description: `${a.name} حوّل شكوى ${t.name} لمستر ${tName} — ${c.title || ""}`, status: "pending", user_id: a.uid, user_name: a.name, user_role: a.role as any, target_user_id: c.instructor_id, metadata: { ticket_id: id, ticket_number: t.number, course_id: courseId } }, request);
            title = `تحويل تذكرة #${t.number} لمستر ${tName}`;
        } else if (action === "return") {
            if (text.length < 5) return err(400, "اكتب سبب الرجوع (مثلاً: دي مشكلة دفع مش تبعي)");
            const backTo = t.transferred_by ? { uid: t.transferred_by, name: t.transferred_by_name || "دعم المنصة" } : null;
            await ref.update({ owner: "platform", status: backTo ? "in_progress" : "open", assignee_id: backTo?.uid || null, assignee_name: backTo?.name || null, assigned_at: backTo ? now : null, returned_count: (t.returned_count || 0) + 1, return_reason: text, updated_at: now });
            if (t.chat_key) await appendChat(t.chat_key, [{ role: "system", text: `رجّعنا شكوتك لفريق دعم المنصة${backTo ? ` (${backTo.name})` : ""}، وهيكمل معاك هنا في نفس المحادثة.` }], { agent_name: backTo?.name || null, teacher_name: null });
            await addEvent(id, { type: "returned", text: `رجّعها لدعم المنصة — السبب: ${text}`, by: a.uid, by_name: a.name });
            title = `المدرس رجّع تذكرة #${t.number} للمنصة`;
        } else if (action === "retake") {
            if (!t.user_id) return err(400, "العميل زائر ومش مسجل");
            const courseId = a.side === "instructor" ? String(t.course_id || "") : String(body?.courseId || "");
            const lessonId = String(body?.lessonId || "");
            if (!ID.test(courseId) || !ID.test(lessonId)) return err(400, "اختار الامتحان");
            const r = await grantRetake(
                { studentId: t.user_id, courseId, lessonId, reason: text || clean(body?.reason, 300), by: { uid: a.uid, name: a.name, role: a.side === "instructor" ? "instructor" : a.role === "admin" ? "admin" : "support" }, ticketId: id },
                request,
            );
            if (!r.ok) return err(r.status, r.error);
            if (t.chat_key) await appendChat(t.chat_key, [{ role: "system", text: `✅ اتسمحلك تعيد "${r.lessonTitle}". افتح الامتحان من الكورس وهتلاقي زرار (ابدأ المحاولة رقم ${r.attempt}). نتيجتك اللي فاتت محفوظة.` }]);
            await addEvent(id, { type: "retake", text: `سمح بإعادة "${r.lessonTitle}" (محاولة ${r.attempt})`, by: a.uid, by_name: a.name, meta: { course_id: courseId, lesson_id: lessonId } });
            await ref.update({ updated_at: now });
            title = `إعادة امتحان من تذكرة #${t.number}`;
        }
    }

    await logServerActivity(
        {
            action: `support_ticket_${action}`,
            category: "ai_support",
            title,
            description: `${a.name} — تذكرة #${t.number} (${t.name} ${t.phone})${text ? `: ${text.slice(0, 200)}` : ""}`,
            status: action === "close" ? "success" : "info",
            user_id: a.uid,
            user_name: a.name,
            user_role: a.role as any,
            metadata: { ticket_id: id, ticket_number: t.number, action, side: a.side },
        },
        request,
    );
    return ok();
}
