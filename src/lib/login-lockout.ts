import { createHash } from "crypto";
import { adminAuth, adminDb } from "@/lib/firebase/admin";

/**
 * Escalating account lockout against password guessing.
 * After MAX_FAILS wrong passwords the account is locked; every new lock lasts longer:
 * 15 min → 1 hour → 1 day → 3 days → 7 days (stays at 7 days). A successful login resets everything.
 * Stored server-only in login_guard/{sha256(email)} (Firestore rules deny clients).
 */
export const MAX_FAILS = 5;
const LOCK_STEPS_MS = [15 * 60e3, 60 * 60e3, 24 * 60 * 60e3, 3 * 24 * 60 * 60e3, 7 * 24 * 60 * 60e3];

const ref = (email: string) => adminDb.collection("login_guard").doc(createHash("sha256").update(email.trim().toLowerCase()).digest("hex"));

export function lockText(ms: number) {
    const m = Math.ceil(ms / 60e3);
    if (m < 60) return `${m} دقيقة`;
    const h = Math.ceil(m / 60);
    if (h < 48) return `${h} ساعة`;
    return `${Math.ceil(h / 24)} يوم`;
}

/** Remaining lock time in ms (0 = not locked). */
export async function lockRemaining(email: string): Promise<number> {
    const d = (await ref(email).get()).data();
    return d?.locked_until && d.locked_until > Date.now() ? d.locked_until - Date.now() : 0;
}

/** Records a wrong password. Returns the new lock (ms) if this attempt locked the account, plus attempts left. */
export async function recordFailure(email: string, ip: string): Promise<{ lockedFor: number; left: number }> {
    const r = ref(email);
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
    await ref(email).set({ reset_requested_at: Date.now() }, { merge: true });
}

/**
 * A locked account opens as soon as its owner really changed the password from the emailed link:
 * Firebase moves tokensValidAfterTime forward on a password change, so it must be newer than the request.
 * Asking for the link alone never opens the lock.
 */
export async function clearLockAfterReset(email: string): Promise<boolean> {
    const d = (await ref(email).get()).data();
    if (!d?.reset_requested_at) return false;
    const account = await adminAuth.getUserByEmail(email).catch(() => null);
    const changedAt = account?.tokensValidAfterTime ? Date.parse(account.tokensValidAfterTime) : 0;
    // both must be older than the change: the request and the last wrong password
    if (changedAt < Math.max(d.reset_requested_at, d.last_fail_at || 0)) return false;
    await recordSuccess(email);
    return true;
}

export async function recordSuccess(email: string) {
    await ref(email).delete().catch(() => {});
}
