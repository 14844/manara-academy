import { createHash, randomBytes } from "crypto";
import { adminAuth, adminDb } from "@/lib/firebase/admin";

/**
 * Escalating account lockout against password guessing.
 * After MAX_FAILS wrong passwords the account is locked; every new lock lasts longer:
 * 15 min → 1 hour → 1 day → 3 days → 7 days (stays at 7 days). A successful login resets everything.
 * Stored server-only in login_guard (Firestore rules deny clients).
 *
 * Two kinds of counter, so a stranger typing wrong passwords can't lock the owner out:
 *  - login_guard/{email}            everyone who never signed in to this account from their browser
 *  - login_guard/{email}_{browser}  a browser that already signed in (random httpOnly cookie), counted on its own
 */
/** 4, not 5: at the fifth wrong password Firebase itself refuses the account for about a minute, its owner included. */
export const MAX_FAILS = 4;
const LOCK_STEPS_MS = [15 * 60e3, 60 * 60e3, 24 * 60 * 60e3, 3 * 24 * 60 * 60e3, 7 * 24 * 60 * 60e3];

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const emailId = (email: string) => sha(email.trim().toLowerCase());
const guard = () => adminDb.collection("login_guard");

export const TRUST_COOKIE = "known_browser";
const TRUST_TOKEN = /^[a-f0-9]{64}$/;

/** Which counter applies to this request: the id of a login_guard document. */
export type LockScope = string;

const trustToken = (request: Request) => {
    const t = request.headers.get("cookie")?.match(/(?:^|;\s*)known_browser=([^;]+)/)?.[1] || "";
    return TRUST_TOKEN.test(t) ? t : "";
};

export async function lockScope(email: string, request: Request): Promise<LockScope> {
    const token = trustToken(request);
    if (!token) return emailId(email);
    const id = `${emailId(email)}_${sha(token)}`;
    return (await guard().doc(id).get()).data()?.trusted === true ? id : emailId(email);
}

/** After a real sign-in: remember this browser for this account. Returns the cookie value to store. */
export async function trustBrowser(email: string, request: Request): Promise<string> {
    const token = trustToken(request) || randomBytes(32).toString("hex");
    await guard().doc(`${emailId(email)}_${sha(token)}`).set({ trusted: true, email_id: emailId(email), fails: 0, level: 0, locked_until: null, seen_at: Date.now() });
    return token;
}

export function lockText(ms: number) {
    const m = Math.ceil(ms / 60e3);
    if (m < 60) return `${m} دقيقة`;
    const h = Math.ceil(m / 60);
    if (h < 48) return `${h} ساعة`;
    return `${Math.ceil(h / 24)} يوم`;
}

/** Remaining lock time in ms (0 = not locked). */
export async function lockRemaining(scope: LockScope): Promise<number> {
    const d = (await guard().doc(scope).get()).data();
    return d?.locked_until && d.locked_until > Date.now() ? d.locked_until - Date.now() : 0;
}

/** Records a wrong password. Returns the new lock (ms) if this attempt locked the account, plus attempts left. */
export async function recordFailure(scope: LockScope, email: string, ip: string): Promise<{ lockedFor: number; left: number }> {
    const r = guard().doc(scope);
    return adminDb.runTransaction(async (t) => {
        const d = (await t.get(r)).data() || {};
        const now = Date.now();
        // a lock that already expired: start counting again but remember the level
        let fails = d.locked_until && d.locked_until <= now ? 0 : d.fails || 0;
        fails += 1;
        let level = d.level || 0;
        let locked_until = d.locked_until && d.locked_until > now ? d.locked_until : null;
        let lockedFor = 0;
        if (fails >= MAX_FAILS) {
            lockedFor = LOCK_STEPS_MS[Math.min(level, LOCK_STEPS_MS.length - 1)];
            locked_until = now + lockedFor;
            level += 1;
            fails = 0;
        }
        t.set(r, { fails, level, locked_until, last_fail_at: now, last_ip: ip.slice(0, 100), email_hint: email.replace(/^(.{2}).*(@.*)$/, "$1***$2") }, { merge: true });
        return { lockedFor, left: lockedFor ? 0 : MAX_FAILS - fails };
    });
}

/** The owner asked for a reset link (see clearLockAfterReset). */
export async function markResetRequested(email: string) {
    await guard().doc(emailId(email)).set({ reset_requested_at: Date.now() }, { merge: true });
}

/**
 * A locked account opens as soon as its owner really changed the password from the emailed link:
 * Firebase moves tokensValidAfterTime forward on a password change, so it must be newer than the request.
 * Asking for the link alone never opens the lock.
 */
export async function clearLockAfterReset(email: string, scope: LockScope): Promise<boolean> {
    const [d, own] = (await adminDb.getAll(guard().doc(emailId(email)), guard().doc(scope))).map((s) => s.data());
    if (!d?.reset_requested_at) return false;
    const account = await adminAuth.getUserByEmail(email).catch(() => null);
    const changedAt = account?.tokensValidAfterTime ? Date.parse(account.tokensValidAfterTime) : 0;
    // both must be older than the change: the request and the last wrong password
    if (changedAt < Math.max(d.reset_requested_at, own?.last_fail_at || 0)) return false;
    await clearAllLocks(email);
    return true;
}

/** A right password clears the counter it was checked against, and only that one. */
export async function recordSuccess(scope: LockScope) {
    const r = guard().doc(scope);
    await (scope.includes("_") ? r.update({ fails: 0, level: 0, locked_until: null }) : r.delete()).catch(() => {});
}

/** The password was changed by its owner (or by the teacher for a team account): every counter starts again. */
export async function clearAllLocks(email: string) {
    const known = await guard().where("email_id", "==", emailId(email)).get();
    const batch = adminDb.batch();
    batch.delete(guard().doc(emailId(email)));
    known.docs.slice(0, 400).forEach((s) => batch.update(s.ref, { fails: 0, level: 0, locked_until: null }));
    await batch.commit();
}
