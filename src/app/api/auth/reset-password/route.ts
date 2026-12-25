import { NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase/admin";
import { checkRateLimitAsync, getClientIp } from "@/lib/rate-limiter";
import { logServerActivity } from "@/lib/server-activity-logger";
import { recordSuccess } from "@/lib/login-lockout";
import { bookPasswordChange, cancelPasswordChange, changesThisMonth, limitText, markCounted, MAX_PASSWORD_CHANGES, settleFirebaseChange } from "@/lib/password-limit";

/** Firebase checks the emailed code. Without newPassword it only validates it. */
async function checkCode(oobCode: string, newPassword?: string) {
    const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:resetPassword?key=${process.env.NEXT_PUBLIC_FIREBASE_API_KEY}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ oobCode, ...(newPassword ? { newPassword } : {}) }),
        cache: "no-store",
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, email: String(data?.email || "").toLowerCase(), type: String(data?.requestType || ""), code: String(data?.error?.message || "") };
}

/** POST { code } checks the link; POST { code, password } sets the new password. */
export async function POST(request: Request) {
    if (!(await checkRateLimitAsync(`reset_ip_${getClientIp(request)}`, 30, 10 * 60)).success) {
        return NextResponse.json({ error: "محاولات كتير. استنى 10 دقايق وحاول تاني." }, { status: 429 });
    }
    const body = await request.json().catch(() => ({}));
    const code = typeof body?.code === "string" ? body.code : "";
    const password = typeof body?.password === "string" ? body.password : null;
    const badLink = () => NextResponse.json({ error: "اللينك انتهى أو اتستخدم قبل كده.", expired: true }, { status: 400 });
    if (!/^[A-Za-z0-9_-]{10,500}$/.test(code)) return badLink();

    try {
        // The code must be a password-reset one (other Firebase emails carry codes too)
        const check = await checkCode(code);
        if (!check.ok || check.type !== "PASSWORD_RESET" || !check.email) {
            if (/USER_DISABLED/.test(check.code)) return NextResponse.json({ error: "الحساب ده موقوف. تواصل مع الإدارة" }, { status: 403 });
            return badLink();
        }
        const account = await adminAuth.getUserByEmail(check.email);
        await settleFirebaseChange(account.uid, request);
        const limited = () => NextResponse.json({ error: limitText(), limit: true }, { status: 429 });
        if (password === null) {
            if ((await changesThisMonth(account.uid)) >= MAX_PASSWORD_CHANGES) return limited();
            return NextResponse.json({ email: check.email });
        }
        if (password.length < 8 || password.length > 200) {
            return NextResponse.json({ error: "كلمة المرور لازم تكون 8 حروف أو أكتر" }, { status: 400 });
        }

        const nth = await bookPasswordChange(account.uid);
        if (nth === null) return limited();
        const done = await checkCode(code, password).catch(async (e) => {
            await cancelPasswordChange(account.uid);
            throw e;
        });
        if (!done.ok) {
            await cancelPasswordChange(account.uid);
            if (/WEAK_PASSWORD|PASSWORD_DOES_NOT_MEET/.test(done.code)) return NextResponse.json({ error: "كلمة المرور ضعيفة، اختار واحدة أقوى" }, { status: 400 });
            return badLink();
        }

        // The owner is proven now: open our lock, and set the same password through the admin side,
        // which also lifts Firebase's own "too many attempts" pause so they can sign in at once.
        await recordSuccess(check.email);
        await adminAuth.updateUser(account.uid, { password }).catch((e) => console.warn("reset: throttle lift failed", e?.code));
        await markCounted(account.uid);
        const profile = (await adminDb.collection("profiles").doc(account.uid).get()).data();
        await logServerActivity(
            {
                action: "password_reset_done",
                category: "security",
                title: "تم تغيير كلمة المرور",
                description: `تم تغيير كلمة مرور الحساب (${check.email}) من رابط البريد، وخرج الحساب من كل الأجهزة (المرة ${nth} من ${MAX_PASSWORD_CHANGES} هذا الشهر)`,
                status: "success",
                user_id: account.uid,
                user_name: profile?.full_name || check.email,
                user_email: check.email,
                user_role: profile?.role || "student",
                metadata: { change_number: nth },
            },
            request,
        );
        return NextResponse.json({ ok: true });
    } catch (e) {
        console.error("reset-password failed:", e);
        return NextResponse.json({ error: "حصلت مشكلة، حاول تاني" }, { status: 500 });
    }
}
