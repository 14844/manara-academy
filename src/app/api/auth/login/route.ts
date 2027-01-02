import { after, NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase/admin";
import { ADMIN_CLAIM, checkAdminCode, sendAdminCode } from "@/lib/admin-code";
import { checkRateLimitAsync, getClientIp } from "@/lib/rate-limiter";
import { logServerActivity } from "@/lib/server-activity-logger";
import { clearLockAfterReset, lockRemaining, lockScope, lockText, recordFailure, recordSuccess } from "@/lib/login-lockout";
import { settleFirebaseChange } from "@/lib/password-limit";

/**
 * POST /api/auth/login { email, password, code? }
 * Password check happens here (not in the browser) so the escalating lockout can't be skipped from the UI.
 * On success returns a one-time custom token; the client exchanges it with signInWithCustomToken.
 */
export async function POST(request: Request) {
    const ip = getClientIp(request);
    // per-IP throttle (spraying many accounts from one IP)
    if (!(await checkRateLimitAsync(`login_ip_${ip}`, 20, 10 * 60)).success) {
        return NextResponse.json({ error: "محاولات كتير من نفس الجهاز. استنى 10 دقايق وحاول تاني." }, { status: 429 });
    }
    const body = await request.json().catch(() => ({}));
    const email = String(body?.email || "").trim().toLowerCase().slice(0, 200);
    const password = String(body?.password || "");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 6 || password.length > 200) {
        return NextResponse.json({ error: "البريد الإلكتروني أو كلمة المرور غير صحيحة" }, { status: 400 });
    }

    const scope = await lockScope(email, request);
    const remaining = await lockRemaining(scope);
    if (remaining > 0 && !(await clearLockAfterReset(email, scope))) {
        return NextResponse.json({ error: `الحساب مقفول مؤقتاً بسبب محاولات دخول غلط كتير. حاول تاني بعد ${lockText(remaining)}.`, locked: true }, { status: 423 });
    }

    const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
    const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${apiKey}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, returnSecureToken: false }),
        cache: "no-store",
    }).catch(() => null);
    if (!res) return NextResponse.json({ error: "مشكلة في الاتصال، حاول تاني" }, { status: 503 });
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
        const code = String(data?.error?.message || "");
        if (/INVALID_PASSWORD|EMAIL_NOT_FOUND|INVALID_LOGIN_CREDENTIALS|INVALID_EMAIL/.test(code)) {
            const { lockedFor, left } = await recordFailure(scope, email, ip);
            await logServerActivity(
                {
                    action: lockedFor ? "account_locked" : "user_login_failed",
                    category: lockedFor ? "security" : "auth",
                    title: lockedFor ? "قفل حساب بسبب محاولات دخول خاطئة" : "فشل تسجيل دخول",
                    description: lockedFor ? `تم قفل الحساب (${email}) لمدة ${lockText(lockedFor)} بعد محاولات كلمة مرور خاطئة متكررة` : `كلمة مرور خاطئة للحساب (${email}) — متبقي ${left} محاولات`,
                    status: "failed",
                    user_id: "guest",
                    user_name: email,
                    user_email: email,
                    user_role: "guest",
                    metadata: { attempted_email: email, locked_for_ms: lockedFor },
                },
                request,
            );
            if (lockedFor) return NextResponse.json({ error: `الحساب اتقفل مؤقتاً ${lockText(lockedFor)} بسبب محاولات غلط كتير.`, locked: true }, { status: 423 });
            return NextResponse.json({ error: `البريد الإلكتروني أو كلمة المرور غير صحيحة${left <= 2 ? ` (فاضل ${left} محاولة قبل قفل الحساب مؤقتاً)` : ""}` }, { status: 401 });
        }
        if (/USER_DISABLED/.test(code)) return NextResponse.json({ error: "الحساب ده موقوف. تواصل مع الإدارة" }, { status: 403 });
        if (/TOO_MANY_ATTEMPTS/.test(code)) return NextResponse.json({ error: "محاولات كتيرة. استنى دقيقتين من غير ما تحاول، وبعدها ادخل تاني." }, { status: 429 });
        return NextResponse.json({ error: "حصل خطأ أثناء تسجيل الدخول" }, { status: 500 });
    }

    // The admin account needs a second step from a browser it doesn't know
    const uid = String(data.localId);
    const isAdmin = (await adminDb.collection("profiles").doc(uid).get()).data()?.role === "admin";
    const knownBrowser = scope.includes("_");
    if (isAdmin && !knownBrowser) {
        const code = String(body?.code || "").replace(/\D/g, "");
        if (!code) {
            // to the address we saved, not the one in Firebase: whoever has the password could have changed that one
            const inbox = (await adminDb.collection("profiles_private").doc(uid).get()).data()?.email || email;
            const sent = await sendAdminCode(uid, inbox);
            if (sent === "too_many") return NextResponse.json({ error: "طلبت أكواد كتير. استنى ساعة، أو ادخل من المتصفح اللي متعود تدخل منه." }, { status: 429 });
            if (sent === "failed") return NextResponse.json({ error: "معرفناش نبعت كود الدخول على الإيميل. ادخل من المتصفح اللي متعود تدخل منه." }, { status: 503 });
            return NextResponse.json({ needCode: true });
        }
        if (!(await checkAdminCode(uid, code))) {
            await logServerActivity({ action: "admin_code_wrong", category: "security", title: "كود دخول الأدمن غلط", description: `كلمة المرور صح والكود غلط لحساب الأدمن (${email}) من متصفح جديد`, status: "failed", user_id: uid, user_name: email, user_email: email, user_role: "admin" }, request);
            return NextResponse.json({ error: "الكود غلط أو انتهى" }, { status: 401 });
        }
    }

    await recordSuccess(scope);
    after(() => settleFirebaseChange(uid, request).catch((e) => console.error("settle password change failed:", e)));
    const token = await adminAuth.createCustomToken(uid, isAdmin ? { [ADMIN_CLAIM]: true } : undefined);
    return NextResponse.json({ token });
}
