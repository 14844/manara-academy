import { adminAuth, adminDb } from "@/lib/firebase/admin";
import { logServerActivity } from "@/lib/server-activity-logger";

/**
 * An account may change its own password from the emailed link at most 3 times per calendar month (Cairo time).
 * Counted in password_changes/{uid}: server only, Firestore rules deny clients.
 */
export const MAX_PASSWORD_CHANGES = 3;

const ref = (uid: string) => adminDb.collection("password_changes").doc(uid);
const monthOf = (at: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", year: "numeric", month: "2-digit" }).format(new Date(at)).slice(0, 7);
const thisMonth = () => monthOf(Date.now());

/** "1 يناير": the first day a blocked account can change its password again. */
export function nextMonthText(): string {
    const [y, m] = thisMonth().split("-").map(Number);
    return new Intl.DateTimeFormat("ar-EG-u-nu-latn", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(y, m, 1)));
}

export const limitText = () => `غيّرت كلمة المرور ${MAX_PASSWORD_CHANGES} مرات الشهر ده، وده أقصى عدد. تقدر تغيّرها تاني من ${nextMonthText()}.`;

export async function changesThisMonth(uid: string): Promise<number> {
    const d = (await ref(uid).get()).data();
    return d?.month === thisMonth() ? d.count || 0 : 0;
}

/** Books one change before it happens, so two requests at the same moment can't pass the limit. Returns its number, or null when the month is used up. */
export async function bookPasswordChange(uid: string): Promise<number | null> {
    const month = thisMonth();
    return adminDb.runTransaction(async (t) => {
        const d = (await t.get(ref(uid))).data();
        const count = d?.month === month ? d.count || 0 : 0;
        if (count >= MAX_PASSWORD_CHANGES) return null;
        t.set(ref(uid), { month, count: count + 1, last_at: new Date().toISOString() }, { merge: true });
        return count + 1;
    });
}

/** The change didn't happen after all: give the booked one back. */
export async function cancelPasswordChange(uid: string): Promise<void> {
    await adminDb.runTransaction(async (t) => {
        const d = (await t.get(ref(uid))).data();
        if (d?.month === thisMonth() && d.count > 0) t.update(ref(uid), { count: d.count - 1 });
    });
}

/** Our own page finished a change: it is already counted, so settleFirebaseChange must skip it. */
export async function markCounted(uid: string): Promise<void> {
    await ref(uid).set({ settled_at: Date.now() }, { merge: true });
}

/** Firebase's plain email was sent: its link opens Firebase's page, which can't tell us about the change. */
export async function markFirebaseLink(uid: string): Promise<void> {
    await ref(uid).set({ firebase_sent_at: Date.now() }, { merge: true });
}

const LINK_LIFE_MS = 65 * 60e3; // the link works for an hour

/**
 * Counts and logs a change made on Firebase's own page. Firebase moves tokensValidAfterTime forward on
 * every password change, so a move while the link was alive is that change. Called at the next sign in or request.
 */
export async function settleFirebaseChange(uid: string, request: Request): Promise<void> {
    if (!(await ref(uid).get()).data()?.firebase_sent_at) return;
    const account = await adminAuth.getUser(uid);
    const changedAt = account.tokensValidAfterTime ? Date.parse(account.tokensValidAfterTime) : 0;
    const counted = await adminDb.runTransaction(async (t) => {
        const d = (await t.get(ref(uid))).data() || {};
        const sent = d.firebase_sent_at || 0;
        if (!sent || changedAt <= Math.max(sent, d.settled_at || 0) || changedAt > sent + LINK_LIFE_MS) return null;
        const month = monthOf(changedAt);
        const count = (d.month === month ? d.count || 0 : 0) + 1;
        t.set(ref(uid), { settled_at: changedAt, ...(month === thisMonth() ? { month, count, last_at: new Date(changedAt).toISOString() } : {}) }, { merge: true });
        return count;
    });
    if (counted === null) return;
    const profile = (await adminDb.collection("profiles").doc(uid).get()).data();
    await logServerActivity(
        {
            action: "password_reset_done",
            category: "security",
            title: "تم تغيير كلمة المرور",
            description: `تم تغيير كلمة مرور الحساب (${account.email}) من رابط Firebase (المرة ${counted} من ${MAX_PASSWORD_CHANGES} هذا الشهر)`,
            status: "success",
            user_id: uid,
            user_name: profile?.full_name || account.email || uid,
            user_email: account.email || "",
            user_role: profile?.role || "student",
            metadata: { change_number: counted, via: "firebase", changed_at: new Date(changedAt).toISOString() },
        },
        request,
    );
}