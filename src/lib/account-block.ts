import { adminDb } from "@/lib/firebase/admin"
import { isStopped } from "@/lib/account-status"

/**
 * Why the platform stopped an account: account_blocks/{uid}, server only (the rules deny it to everyone),
 * so the reason is seen by the platform team and never by the account itself or a teacher.
 */
export const blockRef = (uid: string) => adminDb.collection("account_blocks").doc(uid)
export type BlockInfo = { reason: string; by_name: string; at: number }

/** The account's state right now, for the support team. */
export async function accountState(uid: string): Promise<{ stopped: boolean; block: BlockInfo | null }> {
    const [priv, b] = await adminDb.getAll(adminDb.doc(`profiles_private/${uid}`), blockRef(uid))
    const stopped = isStopped(priv.data()?.status)
    const d = b.data()
    return { stopped, block: stopped && d?.active ? { reason: d.reason || "", by_name: d.by_name || "", at: d.at || 0 } : null }
}

/** Accounts registered with this phone. Writing a number in the chat proves nothing, so this is a hint for support only. */
export async function accountsByPhone(phone: string): Promise<{ uid: string; name: string }[]> {
    const snap = await adminDb.collection("profiles_private").where("phone", "in", [phone, `+2${phone}`, `2${phone}`, `002${phone}`]).limit(3).get()
    const names = await Promise.all(snap.docs.map((d) => adminDb.doc(`profiles/${d.id}`).get()))
    return snap.docs.map((d, i) => ({ uid: d.id, name: names[i].data()?.full_name || "بدون اسم" }))
}
