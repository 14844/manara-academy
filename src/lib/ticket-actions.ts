import { adminDb } from "@/lib/firebase/admin";
import { logServerActivity } from "@/lib/server-activity-logger";
import { addEvent, appendChat, chats, supportTeam, tickets } from "@/lib/support-tickets";
import { grantRetake } from "@/lib/retakes";
import { supportMembers } from "@/lib/teacher-team";
import { accountState } from "@/lib/account-block";
import { logTeacher } from "@/lib/teacher-log";
import type { TeacherUser } from "@/lib/teacher-auth";
import { hasPermission } from "@/lib/permissions";
import { TICKET_DEPTS, deptLabel, deptOf, type TicketDept } from "@/lib/ticket-categories";

/**
 * Ticket actions shared by platform support (/api/admin/tickets/:id) and teachers (/api/instructor/requests/:id).
 *
 * Ownership: exactly one person holds a ticket (assignee). Platform support can transfer a ticket about a course
 * to that course's teacher (owner = "instructor"). It goes to the teacher's support department as a whole (assignee null,
 * the first member to take it holds it) or to the teacher himself when he has no support department. They answer in the
 * same chat, close it, grant a retake, or send it back to platform support. If the teacher hasn't answered within
 * INSTRUCTOR_SLA_MS the ticket shows up again for platform support, who can take it back.
 */
export const INSTRUCTOR_SLA_MS = 24 * 60 * 60 * 1000;

export type Side = "platform" | "instructor";
/** On the instructor side `uid` is the real person (teacher or member) and `teacher` is whose team it is. */
export type Actor = { uid: string; name: string; role: string; side: Side; teacher?: TeacherUser };

export function teacherActor(user: TeacherUser): Actor {
    return { uid: user.actor.uid, name: user.actor.name, role: user.real.role, side: "instructor", teacher: user };
}

type Person = { uid: string; name: string };
/**
 * Who really holds a ticket that is with a teacher. A holder who left the support department doesn't count:
 * the ticket is free for the team again, or with the teacher when no support member is left.
 */
export function teacherHolder(t: any, support: Person[]): Person | null {
    if (t.assignee_id && t.assignee_id === t.instructor_id) return { uid: t.instructor_id, name: t.instructor_name };
    const m = support.find((x) => x.uid === t.assignee_id);
    if (m) return m;
    return support.length ? null : { uid: t.instructor_id, name: t.instructor_name };
}
type Result = { status: number; body: any };
const ok = (body: any = { ok: true }): Result => ({ status: 200, body });
const err = (status: number, error: string): Result => ({ status, body: { error } });
const clean = (v: unknown, max: number) => String(v || "").replace(/[<>]/g, "").trim().slice(0, max);
const ID = /^[\w-]{1,80}$/;

export function isOverdue(t: any, now = Date.now()) {
    return t?.owner === "instructor" && t.status !== "closed" && !t.instructor_first_reply_at && now > (t.instructor_due_at || Infinity);
}

/** Platform support and the admin. The other departments (finance, content, marketing) only work on what support hands them. */
const isSupport = (a: Actor) => a.side === "platform" && hasPermission(a.role, "tickets.manage");
export const staffSees = (role: unknown, t: any) => hasPermission(role, "tickets.manage") || (!!t?.dept && hasPermission(role, "tickets.view") && t.dept === deptOf(role));

/** Platform support follows every ticket, also after a transfer. A department, or a teacher, sees only tickets sent to them. */
export function canSee(t: any, a: Actor) {
    return a.side === "platform" ? staffSees(a.role, t) : t.instructor_id === a.teacher?.uid;
}

/** The customer's money, read only: a student's balance, top-ups and purchases; a teacher's withdrawals. */
async function moneyOf(t: any, a: Actor) {
    if (!t.user_id || a.side !== "platform" || !hasPermission(a.role, "payments.view")) return null;
    const teacher = t.user_role === "instructor";
    const [priv, asks, enr] = await Promise.all([
        adminDb.doc(`profiles_private/${t.user_id}`).get(),
        adminDb.collection(teacher ? "withdrawal_requests" : "wallet_requests").where(teacher ? "instructor_id" : "student_id", "==", t.user_id).limit(200).get(),
        teacher ? null : adminDb.collection("enrollments").where("student_id", "==", t.user_id).limit(100).get(),
    ]);
    const newest = (x: any, y: any) => String(y.at).localeCompare(String(x.at));
    const buys = (enr?.docs || []).map((d) => ({ course_id: String(d.data().course_id), amount: Number(d.data().paid_amount || 0), status: d.data().status || "", at: d.data().enrolled_at || d.data().created_at || "" })).sort(newest).slice(0, 5);
    const titles = await lessonTitles(buys.map((b) => b.course_id));
    return {
        teacher,
        balance: !teacher || hasPermission(a.role, "wallet.view") ? Number(priv.data()?.wallet_balance || 0) : null,
        requests: asks.docs.map((d) => ({ id: d.id, amount: Number(d.data().amount || d.data().net_amount || 0), status: d.data().status || "", from: teacher ? "" : d.data().sender_number || "", at: d.data().created_at || d.data().requested_at || "" })).sort(newest).slice(0, 5),
        purchases: buys.map((b) => ({ ...b, title: titles[b.course_id]?.title || b.course_id })),
    };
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
    const withTeacher = t.owner === "instructor" && t.status !== "closed";
    const support = withTeacher ? await supportMembers(t.instructor_id) : [];
    const holder = withTeacher ? teacherHolder(t, support) : null;
    if (withTeacher) Object.assign(t, { assignee_id: holder?.uid || null, assignee_name: holder?.name || null });
    const isOwner = !!a.teacher?.actor.isOwner;
    const support_ = isSupport(a);
    if (!support_) delete t.phone_accounts;
    const [money, account, chat, ev] = await Promise.all([
        moneyOf(t, a),
        t.user_id ? accountState(t.user_id).catch(() => null) : null,
        t.chat_key ? chats().doc(t.chat_key).get() : null, s.ref.collection("events").orderBy("at", "asc").limit(300).get()]);

    // the student's courses (for transfer) and submitted exams (for retakes)
    let student_courses: any[] = [];
    let student_exams: any[] = [];
    if (t.user_id && (support_ || a.side === "instructor")) {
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
        // internal notes stay with the side that wrote them: the teacher's team, or the platform's
        events: ev.docs.map((d) => ({ id: d.id, ...(d.data() as any) })).filter((e) => e.type !== "note" || (e.meta?.team === "instructor") === (a.side === "instructor")),
        me: a.uid,
        side: a.side,
        isAdmin: a.role === "admin",
        isOwner,
        team:
            a.side === "instructor"
                ? isOwner && support.length
                    ? [{ uid: t.instructor_id, name: a.name, role: "instructor" }, ...support.map((m) => ({ ...m, role: "teacher_assistant" }))]
                    : undefined
                : a.role === "admin"
                  ? await supportTeam()
                  : undefined,
        student_courses,
        student_exams,
        // why it was stopped is for the platform team only
        account: account?.stopped ? { stopped: true, block: support_ ? account.block : null } : null,
        money,
        // support and the admin: everything; a department: answer, note, close, or give it back
        can_support: support_,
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
        platform: ["take", "assign", "takeback", "message", "note", "close", "transfer", "retake", "dept"],
        instructor: ["take", "assign", "message", "note", "close", "return", "retake"],
    };
    if (!allowedHere[a.side].includes(action)) return err(400, "إجراء غير معروف");
    if (a.side === "platform" && !isSupport(a) && !["take", "message", "note", "close", "dept"].includes(action)) return err(403, "ده شغل فريق الدعم");

    if (a.side === "instructor") {
        if (t.owner !== "instructor") return err(400, "الطلب ده رجع لدعم المنصة");
        const support = await supportMembers(t.instructor_id);
        const holder = teacherHolder(t, support);
        if (action === "take" || action === "assign") return moveInsideTeam(id, a, action, String(body?.to || ""), support, request);
        t = { ...t, assignee_id: holder?.uid || null, assignee_name: holder?.name || null };
    }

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
                if (action !== "takeback" && d.owner === "instructor") throw new Error("WITH_TEACHER");
                if (action === "take" && d.assignee_id) throw new Error(`TAKEN:${d.assignee_name}`);
                if (action === "takeback" && !(d.owner === "instructor" && (isOverdue(d, now) || a.role === "admin"))) throw new Error("NOT_OVERDUE");
                // support taking a ticket back from a department brings it back to support
                tx.update(ref, { status: "in_progress", owner: "platform", dept: isSupport(a) ? null : d.dept || null, assignee_id: target.uid, assignee_name: target.name, assigned_at: now, assigned_by_name: action === "assign" ? a.name : null, updated_at: now });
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
            if (t.chat_key) await appendChat(t.chat_key, [{ role: "agent", text, by_team: team, ...speaker(a) }], { agent_name: a.name });
            // first reply speed: per support member, measured from when they got the ticket
            const firstOfMember = a.side === "platform" && !(t.agent_reply || {})[a.uid];
            await ref.update({
                updated_at: now,
                last_agent_at: now,
                ...(a.side === "instructor" && !t.instructor_first_reply_at ? { instructor_first_reply_at: now } : {}),
                ...(a.side === "instructor" && !(t.team_reply || {})[a.uid] ? { [`team_reply.${a.uid}`]: Math.max(0, now - (t.assigned_at || t.transferred_at || now)) } : {}),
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
        } else if (action === "dept") {
            // support → a department, or the department → back to whoever sent it
            const out_ = isSupport(a);
            const dept = (out_ ? String(body?.dept || "") : "") as TicketDept | "";
            if (out_ && !Object.hasOwn(TICKET_DEPTS, dept)) return err(400, "اختار القسم");
            if (text.length < 3) return err(400, out_ ? "اكتب المطلوب من القسم" : "اكتب عملت إيه أو رجّعتها ليه");
            const backTo = !out_ && t.dept_by ? { uid: t.dept_by, name: t.dept_by_name || "الدعم" } : null;
            await ref.update({
                dept: dept || null,
                status: backTo ? "in_progress" : "open",
                assignee_id: backTo?.uid || null,
                assignee_name: backTo?.name || null,
                assigned_at: backTo ? now : null,
                ...(out_ ? { dept_by: a.uid, dept_by_name: a.name } : {}),
                updated_at: now,
            });
            await addEvent(id, { type: "note", text: `${out_ ? `حوّلها لقسم ${deptLabel(dept)}` : `رجّعها من ${deptLabel(t.dept)} للدعم`}: ${text}`, by: a.uid, by_name: a.name, meta: { team: "platform" } });
            if (t.chat_key) await appendChat(t.chat_key, [{ role: "system", text: out_ ? `📌 حوّلنا شكوتك لقسم ${deptLabel(dept)}، وهيردوا عليك هنا في نفس المحادثة.` : "📌 شكوتك رجعت لفريق الدعم، وهيكمل معاك هنا في نفس المحادثة." }], { agent_name: backTo?.name || null });
            title = out_ ? `تحويل تذكرة #${t.number} لقسم ${deptLabel(dept)}` : `رجوع تذكرة #${t.number} للدعم`;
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
            const toTeam = (await supportMembers(c.instructor_id)).length > 0;
            await ref.update({
                owner: "instructor",
                status: "in_progress",
                instructor_id: c.instructor_id,
                instructor_name: tName,
                course_id: courseId,
                course_title: c.title || courseId,
                // to the support department as a whole; to the teacher himself when he has none
                assignee_id: toTeam ? null : c.instructor_id,
                assignee_name: toTeam ? null : tName,
                assigned_at: toTeam ? null : now,
                team_reply: {},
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
                { studentId: t.user_id, courseId, lessonId, reason: text || clean(body?.reason, 300), by: { uid: a.uid, name: a.name, role: a.side === "instructor" ? "instructor" : a.role === "admin" ? "admin" : "support", teacherId: a.teacher?.uid }, ticketId: id },
                request,
            );
            if (!r.ok) return err(r.status, r.error);
            if (t.chat_key) await appendChat(t.chat_key, [{ role: "system", text: `✅ اتسمحلك تعيد "${r.lessonTitle}". افتح الامتحان من الكورس وهتلاقي زرار (ابدأ المحاولة رقم ${r.attempt}). نتيجتك اللي فاتت محفوظة.` }]);
            await addEvent(id, { type: "retake", text: `سمح بإعادة "${r.lessonTitle}" (محاولة ${r.attempt})`, by: a.uid, by_name: a.name, meta: { course_id: courseId, lesson_id: lessonId } });
            await ref.update({ updated_at: now });
            title = `إعادة امتحان من تذكرة #${t.number}`;
        }
    }

    if (a.teacher) {
        await logTeacher(a.teacher, { dept: "support", action: `ticket_${action}`, title: title.replace("تذكرة", "طلب"), description: `${t.name}${text ? `: ${text.slice(0, 300)}` : ""}`, target_id: id, target_name: t.name }, request);
        // the platform log only needs to know that the ticket came back
        if (action !== "return") return ok();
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

/** How the customer sees the person who answers: the teacher, or a named member of his team. */
export function speaker(a: Actor): { by_name: string; by_member?: boolean } {
    if (a.teacher && !a.teacher.actor.isOwner) return { by_name: `${a.name} (تيم مستر ${a.teacher.profile?.full_name || ""})`, by_member: true };
    return { by_name: a.name };
}

/** take: a free ticket (the teacher may take it from a member). assign: the teacher gives it to a member or to himself. */
async function moveInsideTeam(id: string, a: Actor, action: string, to: string, support: Person[], request?: Request): Promise<Result> {
    const teacher = a.teacher!;
    const owner = teacher.actor.isOwner;
    let target: Person = { uid: a.uid, name: a.name };
    if (action === "assign") {
        if (!owner) return err(403, "التوزيع للمدرس بس");
        const m = to === teacher.uid ? target : support.find((x) => x.uid === to);
        if (!m) return err(400, "العضو ده مش في قسم دعم المستر");
        target = m;
    }
    const ref = tickets().doc(id);
    const now = Date.now();
    let before: any;
    try {
        before = await adminDb.runTransaction(async (tx) => {
            const d = (await tx.get(ref)).data();
            if (!d || d.instructor_id !== teacher.uid || d.owner !== "instructor") throw new Error("GONE");
            if (d.status === "closed") throw new Error("CLOSED");
            const holder = teacherHolder(d, support);
            if (holder?.uid === target.uid && d.assignee_id === target.uid) throw new Error("SAME");
            if (holder && holder.uid !== a.uid && !owner) throw new Error(`TAKEN:${holder.name}`);
            tx.update(ref, { assignee_id: target.uid, assignee_name: target.name, assigned_at: now, updated_at: now });
            return { ...d, holder };
        });
    } catch (e: any) {
        const m = String(e?.message || "");
        if (m === "SAME") return ok();
        if (m.startsWith("TAKEN:")) return err(409, `${m.slice(6)} ماسك الطلب ده`);
        if (m === "CLOSED") return err(400, "الطلب مقفول");
        if (m === "GONE") return err(400, "الطلب ده رجع لدعم المنصة");
        throw e;
    }
    const text = target.uid === a.uid ? "استلم الطلب" : `اداه لـ ${target.name}`;
    await addEvent(id, { type: "assigned", text: before.holder && before.holder.uid !== target.uid ? `${text} (كان مع ${before.holder.name})` : text, by: a.uid, by_name: a.name, meta: { team: "instructor", to: target.uid, to_name: target.name } });
    await logTeacher(teacher, { dept: "support", action: `ticket_${action}`, title: `${target.uid === a.uid ? "استلام" : "توزيع"} طلب #${before.number}`, description: `${text} — الطالب ${before.name}`, target_id: id, target_name: before.name }, request);
    return ok();
}

/**
 * Which platform member gets the credit for a ticket. A ticket that is with a teacher counts as solved for whoever
 * transferred it, and stops counting if it comes back.
 */
export function platformCredit(t: any): { uid: string; name: string; at: number } | null {
    if (t.owner === "instructor") return t.transferred_by ? { uid: t.transferred_by, name: t.transferred_by_name || "—", at: t.transferred_at } : null;
    return t.status === "closed" && t.closed_by ? { uid: t.closed_by, name: t.closed_by_name || "—", at: t.closed_at } : null;
}