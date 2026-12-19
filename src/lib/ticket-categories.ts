/** Shared by the chat widget (client) and the ticket APIs (server). No server imports here. */
export const TICKET_CATEGORIES = [
    { id: "payment", label: "الدفع وشحن المحفظة", icon: "💳" },
    { id: "enrollment", label: "الاشتراك في كورس", icon: "📚" },
    { id: "video", label: "الفيديوهات والمحاضرات", icon: "🎬" },
    { id: "exam", label: "الامتحانات والواجبات", icon: "📝" },
    { id: "account", label: "الحساب وتسجيل الدخول", icon: "👤" },
    { id: "instructor", label: "مشكلة مع مدرس", icon: "👨‍🏫" },
    { id: "refund", label: "استرداد فلوس", icon: "🔄" },
    { id: "other", label: "حاجة تانية", icon: "💬" },
] as const

export type TicketCategory = (typeof TICKET_CATEGORIES)[number]["id"]
export type TicketStatus = "open" | "in_progress" | "closed"

export const TICKET_STATUS_LABEL: Record<TicketStatus, string> = {
    open: "مفتوحة",
    in_progress: "جاري العمل عليها",
    closed: "مقفولة",
}

export function categoryLabel(id: string) {
    const c = TICKET_CATEGORIES.find((x) => x.id === id)
    return c ? `${c.icon} ${c.label}` : id
}

export type Intake = { name: string; phone: string; category: TicketCategory }

/** Egyptian mobile numbers: 01[0125]xxxxxxxx (also accepts +20 / 0020 prefixes). Returns normalized 01xxxxxxxxx or null. */
export function normalizePhone(raw: string): string | null {
    let d = String(raw || "").replace(/[\s\-()]/g, "").replace(/[٠-٩]/g, (c) => String("٠١٢٣٤٥٦٧٨٩".indexOf(c)))
    if (d.startsWith("+20")) d = "0" + d.slice(3)
    else if (d.startsWith("0020")) d = "0" + d.slice(4)
    else if (d.startsWith("20") && d.length === 12) d = "0" + d.slice(2)
    return /^01[0125]\d{8}$/.test(d) ? d : null
}

export function parseIntake(x: any): Intake | null {
    if (!x || typeof x !== "object") return null
    const name = String(x.name || "").replace(/[<>]/g, "").trim().slice(0, 80)
    const phone = normalizePhone(String(x.phone || ""))
    const category = String(x.category || "")
    if (name.length < 2 || !phone || !TICKET_CATEGORIES.some((c) => c.id === category)) return null
    return { name, phone, category: category as TicketCategory }
}
