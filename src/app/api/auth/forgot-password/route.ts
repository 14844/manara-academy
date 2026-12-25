import { NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase/admin";
import { checkRateLimitAsync, getClientIp } from "@/lib/rate-limiter";
import { logServerActivity } from "@/lib/server-activity-logger";
import { markResetRequested } from "@/lib/login-lockout";

const SITE = process.env.NEXT_PUBLIC_SITE_URL || "https://manara-academy.vercel.app";

function sendResetEmail(email: string, withReturnLink: boolean) {
    return fetch(`https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${process.env.NEXT_PUBLIC_FIREBASE_API_KEY}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Firebase-Locale": "ar" },
        body: JSON.stringify({ requestType: "PASSWORD_RESET", email, ...(withReturnLink ? { continueUrl: `${SITE}/login` } : {}) }),
        cache: "no-store",
    });
}

/**
 * POST /api/auth/forgot-password { email }
 * Firebase emails the reset link. The answer is the same whether the email has an account or not,
 * so nobody can use this to find out who is registered.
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

    const done = NextResponse.json({ ok: true });
    try {
        const account = await adminAuth.getUserByEmail(email).catch((e: any) => {
            if (e?.code === "auth/user-not-found") return null;
            throw e;
        });
        if (!account || account.disabled) return done;

        const profile = (await adminDb.collection("profiles").doc(account.uid).get()).data();
        // A team member's password belongs to the teacher, who sets a new one from "تيمي"
        if (profile?.role === "teacher_assistant") return done;

        let res = await sendResetEmail(email, true);
        // the return link needs an authorized domain in Firebase; the email matters more than the link
        if (res.status === 400) res = await sendResetEmail(email, false);
        const failed = res.ok ? "" : String((await res.json().catch(() => ({})))?.error?.message || res.status);
        if (!failed) await markResetRequested(email);

        await logServerActivity(
            {
                action: failed ? "password_reset_failed" : "password_reset_requested",
                category: "security",
                title: failed ? "فشل إرسال رابط تغيير كلمة المرور" : "طلب تغيير كلمة المرور",
                description: `${failed ? "تعذر إرسال" : "تم إرسال"} رابط تغيير كلمة المرور إلى (${email})`,
                status: failed ? "failed" : "info",
                user_id: account.uid,
                user_name: profile?.full_name || email,
                user_email: email,
                user_role: profile?.role || "student",
                ...(failed ? { error_message: failed } : {}),
            },
            request,
        );
        return done;
    } catch (e) {
        console.error("forgot-password failed:", e);
        return NextResponse.json({ error: "حصلت مشكلة، حاول تاني بعد شوية" }, { status: 500 });
    }
}
