/** Teacher signup questions + rating schedule. Shared by the signup form, the server and the admin page. */

export const STUDENT_RANGES = [
    { id: "0", label: "لسه ببدأ" },
    { id: "1-50", label: "أقل من 50" },
    { id: "50-200", label: "50 – 200" },
    { id: "200-500", label: "200 – 500" },
    { id: "500-1000", label: "500 – 1000" },
    { id: "1000-3000", label: "1000 – 3000" },
    { id: "3000+", label: "أكتر من 3000" },
] as const

export const HEARD_FROM = [
    { id: "facebook", label: "فيسبوك" },
    { id: "instagram", label: "إنستجرام" },
    { id: "tiktok", label: "تيك توك" },
    { id: "linkedin", label: "لينكدإن" },
    { id: "youtube", label: "يوتيوب" },
    { id: "colleague", label: "مدرس زميل" },
    { id: "other", label: "حاجة تانية" },
] as const

export type StudentRange = (typeof STUDENT_RANGES)[number]["id"]
export type HeardFrom = (typeof HEARD_FROM)[number]["id"]

export const rangeLabel = (id?: string | null) => STUDENT_RANGES.find((r) => r.id === id)?.label || "—"
export const sourceLabel = (id?: string | null) => HEARD_FROM.find((s) => s.id === id)?.label || "—"

/** A "visit" = coming back to the dashboard after at least this long away. */
export const VISIT_GAP_MS = 6 * 60 * 60 * 1000
/** Ask for a rating from this visit on. */
export const RATING_FROM_VISIT = 3
/** After each "later", wait longer before asking again (days). Last value repeats. */
export const RATING_BACKOFF_DAYS = [7, 14, 30, 45, 60]
