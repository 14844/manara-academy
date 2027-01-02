import { after, NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase/admin";
import { checkRateLimitAsync, getClientIp } from "@/lib/rate-limiter";
import { errorText, logServerActivity } from "@/lib/server-activity-logger";
import { markResetRequested } from "@/lib/login-lockout";
import { mailerReady, sendMail } from "@/lib/mailer";
import { passwordLimitEmail, passwordResetEmail, SITE_URL } from "@/lib/email-templates";
import { changesThisMonth, limitText, markFirebaseLink, MAX_PASSWORD_CHANGES, nextMonthText, settleFirebaseChange } from "@/lib/password-limit";

/** Our own designed email, with a link to our own page. Firebase still makes (and later checks) the secret code. */
async function sendOwnEmail(email: string, name?: string) {
    const code = new URL(await adminAuth.generatePasswordResetLink(email)).searchParams.get("oobCode");
    if (!code) throw new Error("NO_RESET_CODE");
    await sendMail({ to: email, ...passwordResetEmail({ name, url: `${SITE_URL}/reset-password?code=${encodeURIComponent(code)}` }) });
}

/** Firebase's plain email: used until SMTP is set up, and whenever our own sending fails. */
async function sendFirebaseEmail(email: string) {
    const send = (extra: object) =>
        fetch(`https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${process.env.NEXT_PUBLIC_FIREBASE_API_KEY}`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-Firebase-Locale": "ar" },
            body: JSON.stringify({ requestType: "PASSWORD_RESET", email, ...extra }),
            cache: "no-store",
        });
    let res = await send({ continueUrl: `${SITE_URL}/login` });
    // the return link needs an authorized domain in Firebase; the email matters more than the link
    if (res.status === 400) res = await send({});
    if (!res.ok) throw new Error(String((await res.json().catch(() => ({})))?.error?.message || res.status));
}

async function handleRequest(email: string, request: Request) {
    const account = await adminAuth.getUserByEmail(email).catch((e: any) => {
        if (e?.code === "auth/user-not-found") return null;
        throw e;
    });
    if (!account || account.disabled) return;

    const profile = (await adminDb.collection("profiles").doc(account.uid).get()).data();
    // A team member's password belongs to the teacher, who sets a new one from "تيمي"
    if (profile?.role === "teacher_assistant") return;

    await settleFirebaseChange(account.uid, request);
    // Used up this month: say so in the inbox only, never on the public page
    if ((await changesThisMonth(account.uid)) >= MAX_PASSWORD_CHANGES) {
        if (mailerReady()) {
            await sendMail({ to: email, ...passwordLimitEmail({ name: profile?.full_name, message: limitText(), from: nextMonthText() }) }).catch((e) => console.warn("limit email failed:", errorText(e)));
        }
        await logServerActivity(
            {
                action: "password_reset_limit",
                category: "security",
                title: "رفض تغيير كلمة المرور: وصل للحد الشهري",
                description: `الحساب (${email}) غيّر كلمة المرور ${MAX_PASSWORD_CHANGES} مرات هذا الشهر وطلب مرة زيادة`,
                status: "failed",
                user_id: account.uid,
                user_name: profile?.full_name || email,
                user_email: email,
                user_role: profile?.role || "student",
            },
            request,
        );
        return;
    }

    let via = "";
    const problems: string[] = [];
    if (mailerReady()) {
        await sendOwnEmail(email, profile?.full_name).then(
            () => { via = "smtp"; },
            (e) => { problems.push(`smtp: ${errorText(e)}`); },
        );
    }
    if (!via) {
        await sendFirebaseEmail(email).then(
            () => { via = "firebase"; },
            (e) => { problems.push(`firebase: ${errorText(e)}`); },
        );
    }
    if (via) await markResetRequested(email);
    if (via === "firebase") await markFirebaseLink(account.uid);

    await logServerActivity(
        {
            action: via ? "password_reset_requested" : "password_reset_failed",
            category: "security",
            title: via ? "طلب تغيير كلمة المرور" : "فشل إرسال رابط تغيير كلمة المرور",
            description: `${via ? "تم إرسال" : "تعذر إرسال"} رابط تغيير كلمة المرور إلى (${email})${via === "firebase" && problems.length ? " عن طريق Firebase لأن إيميل المنصة لم يعمل" : ""}`,
            status: via ? "info" : "failed",
            user_id: account.uid,
            user_name: profile?.full_name || email,
            user_email: email,
            user_role: profile?.role || "student",
            metadata: { via: via || null },
            ...(problems.length ? { error_message: problems.join(" | ").slice(0, 500) } : {}),
        },
        request,
    );
}

/**
 * POST /api/auth/forgot-password { email }
 * The answer is sent before any work starts, so neither its text nor its speed
 * tells anyone whether the email has an account.
 */
export async function POST(request: Request) {
    const ip = getClientIp(request);
    const body = await request.json().catch(() => ({}));
    const email = String(body?.email || "").trim().toLowerCase().slice(0, 200);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return NextResponse.json({ error: "البريد الإلكتروني غير صحيح" }, { status: 400 });
    }
    if (
        !(await checkRateLimitAsync(`forgot_ip_${ip}`, 10, 60 * 60)).success ||
        !(await checkRateLimitAsync(`forgot_email_${email}`, 3, 60 * 60)).success
    ) {
        return NextResponse.json({ error: "طلبت كذا مرة. استنى ساعة وحاول تاني، وبص على الرسايل المزعجة (Spam)." }, { status: 429 });
    }

    after(() => handleRequest(email, request).catch((e) => console.error("forgot-password failed:", e)));
    return NextResponse.json({ ok: true });
}
