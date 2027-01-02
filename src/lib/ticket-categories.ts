/** Shared by the chat widget (client) and the ticket APIs (server). No server imports here. */

/** What a student (or a visitor) can complain about. */
export const STUDENT_TICKET_CATEGORIES = [
    { id: "payment", label: "الدفع وشحن المحفظة", icon: "💳" },
    { id: "enrollment", label: "الاشتراك في كورس", icon: "📚" },
    { id: "video", label: "الفيديوهات والمحاضرات", icon: "🎬" },
    { id: "exam", label: "الامتحانات والواجبات", icon: "📝" },
    { id: "account", label: "الحساب وتسجيل الدخول", icon: "👤" },
    { id: "instructor", label: "مشكلة مع مدرس", icon: "👨‍🏫" },
    { id: "refund", label: "استرداد فلوس", icon: "🔄" },
    { id: "other", label: "حاجة تانية", icon: "💬" },
] as const

/** A teacher's problems are different: their course, uploads, students, money, plan. */
export const INSTRUCTOR_TICKET_CATEGORIES = [
    { id: "t_course", label: "إنشاء الكورس ومراجعته ونشره", icon: "🧑‍🏫" },
    { id: "t_upload", label: "رفع الفيديوهات والملفات", icon: "⬆️" },
    { id: "t_exams", label: "الامتحانات والتصحيح", icon: "📝" },
    { id: "t_students", label: "الطلاب والاشتراكات", icon: "👥" },
    { id: "t_earnings", label: "الأرباح والسحب", icon: "💰" },
    { id: "t_plan", label: "الباقة والاشتراك", icon: "👑" },
    { id: "t_reports", label: "التقارير والإحصائيات", icon: "📊" },
    { id: "t_account", label: "الحساب والتفعيل", icon: "👤" },
    { id: "t_bug", label: "عطل أو حاجة مش شغالة", icon: "🛠️" },
    { id: "t_other", label: "حاجة تانية", icon: "💬" },
] as const

/** Every category (labels, validation, admin filters). */
export const TICKET_CATEGORIES = [...STUDENT_TICKET_CATEGORIES, ...INSTRUCTOR_TICKET_CATEGORIES] as const

export const categoriesFor = (role?: string | null) => (role === "instructor" ? INSTRUCTOR_TICKET_CATEGORIES : STUDENT_TICKET_CATEGORIES)
export const isInstructorCategory = (id?: string | null) => !!id && id.startsWith("t_")

export type TicketCategory = (typeof TICKET_CATEGORIES)[number]["id"]
/** Images per support chat (customer + support together). Images only. */
export const MAX_CHAT_IMAGES = 5

export type TicketStatus = "open" | "in_progress" | "closed"

export const TICKET_STATUS_LABEL: Record<TicketStatus, string> = {
    open: "مفتوحة",
    in_progress: "جاري العمل عليها",
    closed: "مقفولة",
}

/** Departments support can hand a ticket to, when the fix is in their hands and not support's. */
export const TICKET_DEPTS = {
    finance: { role: "finance_manager", label: "المالية", hint: "شحن، سحب، استرداد، باقات" },
    content: { role: "content_reviewer", label: "مراجعة المحتوى", hint: "اعتماد كورس أو رفضه" },
    marketing: { role: "marketing_team", label: "التسويق", hint: "كوبونات وعروض" },
} as const
export type TicketDept = keyof typeof TICKET_DEPTS
export const deptOf = (role: unknown) => (Object.keys(TICKET_DEPTS) as TicketDept[]).find((k) => TICKET_DEPTS[k].role === role) || null
export const deptLabel = (d: unknown) => TICKET_DEPTS[d as TicketDept]?.label || ""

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

/** role given (server): the category must belong to that role's list (a teacher can't pick student categories and vice versa). */
export function parseIntake(x: any, role?: string | null): Intake | null {
    if (!x || typeof x !== "object") return null
    const name = String(x.name || "").replace(/[<>]/g, "").trim().slice(0, 80)
    const phone = normalizePhone(String(x.phone || ""))
    const category = String(x.category || "")
    if (name.length < 2 || !phone || !(role !== undefined ? categoriesFor(role) : TICKET_CATEGORIES).some((c) => c.id === category)) return null
    return { name, phone, category: category as TicketCategory }
}
