import { randomBytes } from "crypto";
import { adminDb } from "@/lib/firebase/admin";
import { logServerActivity } from "@/lib/server-activity-logger";
import { categoryLabel, type Intake, type TicketStatus } from "@/lib/ticket-categories";

/**
 * Support tickets (server only; Firestore rules deny clients).
 *  support_chats/{chatKey}          chat transcript + intake of one chat session
 *  support_tickets/{id}             the ticket (number, status, assignee, closing info)
 *  support_tickets/{id}/events/*    full timeline: created, chat messages, assign, notes, close, notified
 * All dates are written by the server.
 */

export const chats = () => adminDb.collection("support_chats");
export const tickets = () => adminDb.collection("support_tickets");

export function chatKey(uid: string | null | undefined, sessionId: string) {
    return uid ? `u_${uid}_${sessionId}` : `g_${sessionId}`;
}

export type ChatMsg = { role: "user" | "assistant"; text: string; at: number };

export async function addEvent(ticketId: string, ev: { type: string; text?: string; by?: string; by_name?: string; meta?: Record<string, any> }) {
    const now = Date.now();
    await tickets().doc(ticketId).collection("events").add({ ...ev, at: now, at_iso: new Date(now).toISOString() });
}

/** Append chat lines to the transcript; if this chat already has a live ticket, mirror them into its timeline. */
export async function recordChat(key: string, intake: Intake | null, userId: string | null, lines: ChatMsg[]) {
    const ref = chats().doc(key);
    const snap = await ref.get();
    const data = snap.data() || {};
    const prev: ChatMsg[] = Array.isArray(data.messages) ? data.messages : [];
    const messages = [...prev, ...lines].slice(-120);
    await ref.set(
        {
            messages,
            ...(intake ? { intake } : {}),
            user_id: userId || data.user_id || null,
            updated_at: Date.now(),
            created_at: data.created_at || Date.now(),
        },
        { merge: true },
    );
    if (data.ticket_id && data.ticket_status !== "closed") {
        for (const l of lines) await addEvent(data.ticket_id, { type: l.role === "user" ? "chat_user" : "chat_bot", text: l.text, by_name: l.role === "user" ? intake?.name || data.intake?.name : "الآلي" });
    }
    return { ...data, messages };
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

/** Create (or reuse) the ticket of a chat session. */
export async function createTicket(key: string, opts: { intake: Intake; userId: string | null; userRole?: string; reason: "ai" | "user" | "fallback"; request?: Request }) {
    const chatRef = chats().doc(key);
    const chat = (await chatRef.get()).data() || {};
    if (chat.ticket_id && chat.ticket_status !== "closed") {
        const t = await tickets().doc(chat.ticket_id).get();
        if (t.exists && t.data()?.status !== "closed") return { id: t.id, number: t.data()!.number, token: t.data()!.access_token, existed: true };
    }
    const messages: ChatMsg[] = Array.isArray(chat.messages) ? chat.messages : [];
    const firstUser = messages.find((m) => m.role === "user")?.text || "";
    const lastUser = [...messages].reverse().find((m) => m.role === "user")?.text || "";
    const number = await nextNumber();
    const token = randomBytes(18).toString("hex");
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
        first_message: firstUser.slice(0, 500),
        transcript: messages.slice(-60),
        chat_key: key,
        reason: opts.reason,
        access_token: token,
        user_notified: false,
        assignee_id: null,
        assignee_name: null,
        created_at: now,
        updated_at: now,
    });
    await chatRef.set({ ticket_id: ref.id, ticket_status: "open" }, { merge: true });
    await addEvent(ref.id, {
        type: "created",
        text: opts.reason === "user" ? "العميل طلب تحويل الشكوى لفريق الدعم" : "الآلي محلّش المشكلة فحوّلها لفريق الدعم",
        by_name: opts.intake.name,
        meta: { category: opts.intake.category, phone: opts.intake.phone },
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
    return { id: ref.id, number, token, existed: false };
}

export function closedMessage(number: number, resolution?: string) {
    return `✅ شكوتك رقم #${number} اتحلت${resolution ? `: ${resolution}` : "."}\n\nهل أقدر أساعدك بحاجة تانية؟`;
}
