import { NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase/admin";
import { getTeacherAuth, type TeacherUser } from "@/lib/teacher-auth";
import { logTeacher, teacherLogs } from "@/lib/teacher-log";
import { loadTeam, releaseMemberTickets, teamCol, toMember, workingMembers, type TeamMember } from "@/lib/teacher-team";
import { departmentLabel, isDepartment, type TeamDepartment } from "@/lib/team-departments";
import { getEffectivePlan } from "@/lib/plans";
import { checkRateLimitAsync } from "@/lib/rate-limiter";
import { logServerActivity } from "@/lib/server-activity-logger";
import { logActor, logRouteFailure } from "@/lib/server-auth";
import { recordSuccess } from "@/lib/login-lockout";

/** Paused accounts are kept, so cap how many one teacher can create in total. */
const MAX_ACCOUNTS = 40;

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
const depts = (v: unknown): TeamDepartment[] => [...new Set((Array.isArray(v) ? v : []).filter(isDepartment))];
const deptText = (d: TeamDepartment[]) => d.map(departmentLabel).join("، ");
const isBlocked = (status: unknown) => !["active", "approved"].includes(String(status));

async function planOf(uid: string) {
    return getEffectivePlan((await adminDb.doc(`profiles_private/${uid}`).get()).data()).plan;
}

/** The platform log keeps only security facts about the team: who was added, suspended or removed. */
function logPlatform(user: TeacherUser, request: Request, action: string, title: string, member: { uid: string; name: string; email: string }) {
    return logServerActivity(
        {
            action,
            category: "security",
            title,
            description: `${title}: ${member.name} (${member.email}) — تيم ${user.actor.name}`,
            status: "success",
            ...logActor(user.real),
            target_user_id: member.uid,
            target_user_name: member.name,
        },
        request,
    );
}

/** GET — the teacher's team with what each member did in the last 7 days. */
export async function GET(request: Request) {
    const user = await getTeacherAuth(request, "owner");
    if (!user) return bad("غير مصرح", 403);

    const [all, plan, logs] = await Promise.all([
        loadTeam(user.uid),
        planOf(user.uid),
        teacherLogs(user.uid).where("at", ">=", Date.now() - 7 * 864e5).orderBy("at", "desc").limit(2000).select("actor_id").get(),
    ]);
    const team = all.filter((m) => m.status !== "removed");
    const working = new Set(workingMembers(team, plan.teamLimit).map((m) => m.uid));
    const refs = team.flatMap((m) => [adminDb.doc(`profiles/${m.uid}`), adminDb.doc(`profiles_private/${m.uid}`)]);
    const docs = refs.length ? await adminDb.getAll(...refs) : [];
    const week: Record<string, number> = {};
    logs.docs.forEach((d) => (week[d.data().actor_id] = (week[d.data().actor_id] || 0) + 1));

    return NextResponse.json({
        planName: plan.name,
        limit: plan.teamLimit,
        active: team.filter((m) => m.status === "active").length,
        members: team.map((m, i) => ({
            uid: m.uid,
            name: m.name,
            email: m.email,
            departments: m.departments,
            created_at: m.created_at,
            last_login: docs[i * 2]?.data()?.last_login || null,
            week: week[m.uid] || 0,
            state: isBlocked(docs[i * 2 + 1]?.data()?.status) ? "blocked" : m.status === "paused" ? "paused" : working.has(m.uid) ? "active" : "over_limit",
        })),
    });
}

/** POST { action: create | update | password | pause | resume | remove, ... } — the teacher only. */
export async function POST(request: Request) {
    const user = await getTeacherAuth(request, "owner");
    if (!user) return bad("غير مصرح", 403);
    try {
        if (!(await checkRateLimitAsync(`team_${user.uid}`, 30, 600)).success) return bad("محاولات كتير، استنى شوية", 429);
        const body = (await request.json().catch(() => ({}))) || {};
        if (body.action === "create") return await create(user, body, request);

        const uid = String(body.uid || "");
        if (!/^[\w-]{1,128}$/.test(uid)) return bad("بيانات غير صالحة");
        const [snap, profile, priv] = await Promise.all([teamCol().doc(uid).get(), adminDb.doc(`profiles/${uid}`).get(), adminDb.doc(`profiles_private/${uid}`).get()]);
        const member = snap.exists ? toMember(uid, snap.data()!) : null;
        // the account must be this teacher's AND still a team account, before touching its password
        if (!member || member.instructor_id !== user.uid || member.status === "removed" || profile.data()?.role !== "teacher_assistant") return bad("العضو ده مش في تيمك", 404);

        switch (body.action) {
            case "update":
                return await update(user, member, body, request);
            case "password":
                return await password(user, member, body, request);
            case "pause":
                return await pause(user, member, request);
            case "resume":
                return await resume(user, member, request);
            case "remove":
                if (isBlocked(priv.data()?.status)) return bad("الحساب ده موقوف من المنصة لأسباب أمان. كلّم دعم المنصة.", 403);
                return await remove(user, member, request);
            default:
                return bad("إجراء غير صالح");
        }
    } catch (error) {
        console.error("Team error:", error);
        await logRouteFailure(request, { action: "team_action_failed", category: "security", title: "فشل إجراء على تيم مدرس", description: "تعذر تنفيذ الإجراء على التيم", error, user: user.real });
        return bad("حصل خطأ، جرّب تاني", 500);
    }
}

async function create(user: TeacherUser, body: any, request: Request) {
    const name = String(body.name || "").trim().replace(/\s+/g, " ").slice(0, 80);
    const email = String(body.email || "").trim().toLowerCase().slice(0, 200);
    const pass = String(body.password || "");
    const departments = depts(body.departments);
    if (name.length < 3) return bad("اكتب اسم العضو");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return bad("الإيميل مش صحيح");
    if (pass.length < 8 || pass.length > 100) return bad("الباسورد لازم 8 حروف أو أكتر");
    if (!departments.length) return bad("اختار قسم واحد على الأقل");

    const [plan, all] = await Promise.all([planOf(user.uid), loadTeam(user.uid)]);
    const team = all.filter((m) => m.status !== "removed");
    if (plan.teamLimit === 0) return bad("التيم متاح من باقة المحترف", 403);
    if (team.filter((m) => m.status === "active").length >= plan.teamLimit) return bad(`باقتك فيها ${plan.teamLimit} أعضاء بس. وقّف عضو أو رقّي باقتك.`, 403);
    if (team.length >= MAX_ACCOUNTS) return bad("وصلت لأقصى عدد حسابات. احذف حسابات قديمة الأول.", 403);

    let uid: string;
    try {
        uid = (await adminAuth.createUser({ email, password: pass, displayName: name })).uid;
    } catch (e: any) {
        if (e?.code === "auth/email-already-exists") return bad("الإيميل ده مسجل على المنصة قبل كده. استخدم إيميل تاني.", 409);
        if (e?.code === "auth/invalid-email") return bad("الإيميل مش صحيح");
        if (e?.code === "auth/invalid-password") return bad("الباسورد ضعيف، اختار واحد أقوى");
        throw e;
    }
    const now = new Date().toISOString();
    try {
        const batch = adminDb.batch();
        batch.create(adminDb.doc(`profiles/${uid}`), { full_name: name, role: "teacher_assistant", created_at: now, updated_at: now });
        batch.create(adminDb.doc(`profiles_private/${uid}`), { email, status: "approved", wallet_balance: 0, created_at: now, updated_at: now });
        batch.create(teamCol().doc(uid), { instructor_id: user.uid, name, email, departments, status: "active", created_at: now });
        await batch.commit();
    } catch (e) {
        await adminAuth.deleteUser(uid).catch(() => {});
        throw e;
    }
    await Promise.all([
        logTeacher(user, { dept: "team", action: "member_added", title: "إضافة عضو", description: `ضاف ${name} في: ${deptText(departments)}`, target_id: uid, target_name: name }, request),
        logPlatform(user, request, "team_member_added", "إضافة عضو لتيم مدرس", { uid, name, email }),
    ]);
    return NextResponse.json({ ok: true, uid });
}

async function update(user: TeacherUser, m: TeamMember, body: any, request: Request) {
    const name = String(body.name || m.name).trim().replace(/\s+/g, " ").slice(0, 80);
    const departments = depts(body.departments);
    if (name.length < 3) return bad("اكتب اسم العضو");
    if (!departments.length) return bad("اختار قسم واحد على الأقل");
    const batch = adminDb.batch();
    batch.update(teamCol().doc(m.uid), { name, departments, updated_at: new Date().toISOString() });
    if (name !== m.name) batch.update(adminDb.doc(`profiles/${m.uid}`), { full_name: name });
    await batch.commit();
    if (m.departments.includes("support") && !departments.includes("support")) await releaseMemberTickets(user.uid, m.uid);
    await logTeacher(user, { dept: "team", action: "member_updated", title: "تعديل عضو", description: `${name}: ${deptText(m.departments)} ← بقى: ${deptText(departments)}`, target_id: m.uid, target_name: name }, request);
    return NextResponse.json({ ok: true });
}

async function password(user: TeacherUser, m: TeamMember, body: any, request: Request) {
    const pass = String(body.password || "");
    if (pass.length < 8 || pass.length > 100) return bad("الباسورد لازم 8 حروف أو أكتر");
    try {
        await adminAuth.updateUser(m.uid, { password: pass });
    } catch (e: any) {
        if (e?.code === "auth/invalid-password") return bad("الباسورد ضعيف، اختار واحد أقوى");
        throw e;
    }
    await adminAuth.revokeRefreshTokens(m.uid); // signed out everywhere at once
    await recordSuccess(m.email); // clears a lock caused by wrong passwords
    await Promise.all([
        logTeacher(user, { dept: "team", action: "member_password", title: "باسورد جديد لعضو", description: `غيّر باسورد ${m.name}`, target_id: m.uid, target_name: m.name }, request),
        logPlatform(user, request, "team_member_password", "كلمة مرور جديدة لعضو في تيم مدرس", m),
    ]);
    return NextResponse.json({ ok: true });
}

async function pause(user: TeacherUser, m: TeamMember, request: Request) {
    if (m.status === "paused") return NextResponse.json({ ok: true });
    // our own flag first: every request checks it, so access stops even if the next step fails
    await teamCol().doc(m.uid).update({ status: "paused", paused_at: new Date().toISOString() });
    await adminAuth.updateUser(m.uid, { disabled: true });
    await adminAuth.revokeRefreshTokens(m.uid);
    await releaseMemberTickets(user.uid, m.uid);
    await Promise.all([
        logTeacher(user, { dept: "team", action: "member_paused", title: "إيقاف عضو", description: `وقّف ${m.name}`, target_id: m.uid, target_name: m.name }, request),
        logPlatform(user, request, "team_member_paused", "إيقاف عضو في تيم مدرس", m),
    ]);
    return NextResponse.json({ ok: true });
}

async function resume(user: TeacherUser, m: TeamMember, request: Request) {
    if (m.status === "active") return NextResponse.json({ ok: true });
    const [plan, team] = await Promise.all([planOf(user.uid), loadTeam(user.uid)]);
    if (plan.teamLimit === 0) return bad("التيم متاح من باقة المحترف", 403);
    if (team.filter((x) => x.status === "active").length >= plan.teamLimit) return bad(`باقتك فيها ${plan.teamLimit} أعضاء بس. وقّف عضو تاني الأول.`, 403);
    await adminAuth.updateUser(m.uid, { disabled: false });
    await teamCol().doc(m.uid).update({ status: "active", paused_at: null });
    await Promise.all([
        logTeacher(user, { dept: "team", action: "member_resumed", title: "تشغيل عضو", description: `رجّع ${m.name} للشغل`, target_id: m.uid, target_name: m.name }, request),
        logPlatform(user, request, "team_member_resumed", "إعادة تشغيل عضو في تيم مدرس", m),
    ]);
    return NextResponse.json({ ok: true });
}

/** Deletes the login; the team record stays as "removed" so the log keeps the name. */
async function remove(user: TeacherUser, m: TeamMember, request: Request) {
    await teamCol().doc(m.uid).update({ status: "removed", removed_at: new Date().toISOString() });
    await adminAuth.deleteUser(m.uid).catch((e: any) => {
        if (e?.code !== "auth/user-not-found") throw e;
    });
    const batch = adminDb.batch();
    batch.delete(adminDb.doc(`profiles/${m.uid}`));
    batch.delete(adminDb.doc(`profiles_private/${m.uid}`));
    await batch.commit();
    await releaseMemberTickets(user.uid, m.uid);
    await Promise.all([
        logTeacher(user, { dept: "team", action: "member_removed", title: "حذف عضو", description: `حذف حساب ${m.name}`, target_id: m.uid, target_name: m.name }, request),
        logPlatform(user, request, "team_member_removed", "حذف عضو من تيم مدرس", m),
    ]);
    return NextResponse.json({ ok: true });
}
