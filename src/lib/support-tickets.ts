import { adminDb } from "@/lib/firebase/admin";
import { logServerActivity } from "@/lib/server-activity-logger";
import { accountsByPhone, accountState } from "@/lib/account-block";
import { categoryLabel, type Intake, type TicketStatus } from "@/lib/ticket-categories";

/**
 * Support chat + tickets (server only; Firestore rules deny clients).
 *
 * One chat = one problem:
 *   state "bot"     → the AI answers
 *   state "ticket"  → escalated; the AI is silent, the support member who took it talks to the customer here
 *   state "closed"  → finished (solved or not); the customer must start a new chat (new intake form)
 *
 *  support_chats/{chatKey}         the conversation (source of truth for customer and support)
 *  support_tickets/{id}            ticket: number, status, owner (one person only), closing info
 *  support_tickets/{id}/events/*   audit trail: created, taken, internal notes, closed
 * All dates are written by the server.
 */

export const chats = () => adminDb.collection("support_chats");
export const tickets = () => adminDb.collection("support_tickets");

export function chatKey(uid: string | null | undefined, sessionId: string) {
    return uid ? `u_${uid}_${sessionId}` : `g_${sessionId}`;
}

export type ChatRole = "user" | "assistant" | "agent" | "system";
export type ChatMsg = { role: ChatRole; text: string; at: number; by_name?: string; by_team?: "platform" | "instructor"; by_member?: boolean; image?: string };
export type ChatState = "bot" | "ticket" | "closed";

const MAX_MSGS = 300;

export async function addEvent(ticketId: string, ev: { type: string; text?: string; by?: string; by_name?: string; meta?: Record<string, any> }) {
    const now = Date.now();
    await tickets().doc(ticketId).collection("events").add({ ...ev, at: now, at_iso: new Date(now).toISOString() });
}

/** Append lines to a chat (transaction so customer and support writes never overwrite each other). */
export async function appendChat(key: string, lines: Omit<ChatMsg, "at">[], extra: Record<string, any> = {}) {
    const ref = chats().doc(key);
    return adminDb.runTransaction(async (t) => {
        const data = (await t.get(ref)).data() || {};
        const now = Date.now();
        const prev: ChatMsg[] = Array.isArray(data.messages) ? data.messages : [];
        const messages = [...prev, ...lines.map((l, i) => ({ ...l, at: now + i }))].slice(-MAX_MSGS);
        t.set(ref, { messages, updated_at: now, created_at: data.created_at || now, state: data.state || "bot", ...extra }, { merge: true });
        return { ...data, ...extra, messages };
    });
}

/** What the customer's widget is allowed to see. */
export function publicChat(d: any) {
    return {
        state: (d?.state || "bot") as ChatState,
        intake: d?.intake || null,
        ticket_number: d?.ticket_number || null,
        agent_name: d?.agent_name || null,
        // closed complaint → the customer can rate the help they got, once
        can_rate: d?.state === "closed" && !!d?.ticket_id && !d?.rating,
        rating: d?.rating?.stars || null,
        messages: (Array.isArray(d?.messages) ? d.messages : []).map((m: ChatMsg) => ({ role: m.role, text: m.text, at: m.at, by_name: m.by_name || null, by_team: m.by_team || null, by_member: !!m.by_member, image: m.image || null })),
    };
}

/** People a ticket can be assigned to (support team + admins). */
export async function supportTeam(): Promise<{ uid: string; name: string; role: string }[]> {
    const snap = await adminDb.collection("profiles").where("role", "in", ["support_team", "admin"]).get();
    return snap.docs.map((d) => ({ uid: d.id, name: d.data().full_name || d.data().email || d.id, role: d.data().role }));
}

async function nextNumber() {
    const ref = adminDb.collection("counters").doc("support_tickets");
    return adminDb.runTransaction(async (t) => {
        const s = await t.get(ref);
        const n = (s.data()?.value || 1000) + 1;
        t.set(ref, { value: n }, { merge: true });
        return n;
    });
}

/** Escalate a chat to the support team (once per chat). */
export async function createTicket(key: string, opts: { intake: Intake; userId: string | null; userRole?: string; reason: "ai" | "user"; request?: Request }) {
    const chatRef = chats().doc(key);
    const chat = (await chatRef.get()).data() || {};
    if (chat.state === "ticket" && chat.ticket_id) return { id: chat.ticket_id as string, number: chat.ticket_number as number, existed: true };
    if (chat.state === "closed") throw new Error("CHAT_CLOSED");

    const messages: ChatMsg[] = Array.isArray(chat.messages) ? chat.messages : [];
    const firstUser = messages.find((m) => m.role === "user")?.text || "";
    const lastUser = [...messages].reverse().find((m) => m.role === "user")?.text || "";
    const number = await nextNumber();
    const state = opts.userId ? await accountState(opts.userId).catch(() => null) : null;
    // a visitor: does the number belong to an account? shown to platform support as a hint, not a proof
    const sameNumber = opts.userId ? [] : await accountsByPhone(opts.intake.phone).catch(() => []);
    const now = Date.now();
    const ref = tickets().doc();
    await ref.set({
        number,
        status: "open" as TicketStatus,
        category: opts.intake.category,
        name: opts.intake.name,
        phone: opts.intake.phone,
        user_id: opts.userId,
        user_role: opts.userRole || (opts.userId ? "student" : "guest"),
        subject: (lastUser || firstUser).slice(0, 200),
        chat_key: key,
        reason: opts.reason,
        account_stopped: !!state?.stopped,
        ...(sameNumber.length ? { phone_accounts: sameNumber } : {}),
        assignee_id: null,
        assignee_name: null,
        last_customer_at: now,
        created_at: now,
        updated_at: now,
    });
    await appendChat(
        key,
        [{ role: "system", text: `📌 شكوتك اتحولت لفريق دعم المنصة برقم #${number}. حد من الفريق هيرد عليك هنا في نفس المحادثة، وممكن يكلمك على ${opts.intake.phone}.` }],
        { state: "ticket", ticket_id: ref.id, ticket_number: number, intake: opts.intake },
    );
    await addEvent(ref.id, {
        type: "created",
        text: opts.reason === "user" ? "العميل طلب تحويل الشكوى لفريق الدعم" : "الآلي محلّش المشكلة فحوّلها لفريق الدعم",
        by_name: opts.intake.name,
    });
    await logServerActivity(
        {
            action: "support_ticket_created",
            category: "ai_support",
            title: `تذكرة دعم جديدة #${number}`,
            description: `${opts.intake.name} (${opts.intake.phone}) — ${categoryLabel(opts.intake.category)}: "${(lastUser || firstUser).slice(0, 150)}"`,
            status: "pending",
            user_id: opts.userId || "guest",
            user_name: opts.intake.name,
            user_role: (opts.userRole as any) || (opts.userId ? "student" : "guest"),
            metadata: { ticket_id: ref.id, ticket_number: number, category: opts.intake.category, reason: opts.reason },
        },
        opts.request,
    );
    return { id: ref.id, number, existed: false };
}
