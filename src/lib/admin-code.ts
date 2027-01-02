import { createHash, randomInt, timingSafeEqual } from "crypto";
import { adminDb } from "@/lib/firebase/admin";
import { checkRateLimitAsync } from "@/lib/rate-limiter";
import { mailerReady, sendMail } from "@/lib/mailer";
import { adminCodeEmail } from "@/lib/email-templates";

/**
 * Second step for the admin account: from a browser that never signed in to it before, the password alone is not
 * enough, a code sent to the admin's inbox is needed too. Students and teachers never see this.
 *
 * The sign-in token then carries ADMIN_CLAIM. The server session and the database rules both ask for it, so signing in
 * to Firebase directly with a stolen password gives no admin power.
 */
export const ADMIN_CLAIM = "av";

const CODE_MS = 10 * 60_000;
const MAX_TRIES = 5;
const ref = (uid: string) => adminDb.collection("login_guard").doc(`code_${uid}`);
export const hashCode = (uid: string, code: string) => createHash("sha256").update(`${uid}:${code}`).digest("hex");

export async function sendAdminCode(uid: string, email: string): Promise<"sent" | "too_many" | "failed"> {
    if (!(await checkRateLimitAsync(`admin_code_${uid}`, 5, 60 * 60)).success) return "too_many";
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    await ref(uid).set({ hash: hashCode(uid, code), expires: Date.now() + CODE_MS, tries: 0 });
    if (!mailerReady()) return "failed";
    return sendMail({ to: email, ...adminCodeEmail(code) }).then(
        () => "sent" as const,
        (e) => {
            console.error("admin code email failed:", e?.message);
            return "failed" as const;
        },
    );
}

/** One right answer uses the code up; five wrong ones cancel it. */
export async function checkAdminCode(uid: string, code: string): Promise<boolean> {
    return adminDb.runTransaction(async (t) => {
        const d = (await t.get(ref(uid))).data();
        if (!d || d.expires < Date.now() || d.tries >= MAX_TRIES) return false;
        const ok = timingSafeEqual(Buffer.from(hashCode(uid, code)), Buffer.from(String(d.hash)));
        if (ok) t.delete(ref(uid));
        else t.update(ref(uid), { tries: d.tries + 1 });
        return ok;
    });
}
