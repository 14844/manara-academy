/** Choices on the signup form (tap, don't type) — shared by the form, the server check and the admin pages. */

export const GRADES = [
    { id: "primary_4", label: "رابعة ابتدائي" },
    { id: "primary_5", label: "خامسة ابتدائي" },
    { id: "primary_6", label: "سادسة ابتدائي" },
    { id: "prep_1", label: "أولى إعدادي" },
    { id: "prep_2", label: "تانية إعدادي" },
    { id: "prep_3", label: "تالتة إعدادي" },
    { id: "sec_1", label: "أولى ثانوي" },
    { id: "sec_2", label: "تانية ثانوي" },
    { id: "sec_3", label: "تالتة ثانوي" },
] as const

export const SUBJECTS = [
    { id: "arabic", label: "لغة عربية" },
    { id: "english", label: "لغة إنجليزية" },
    { id: "french", label: "لغة فرنسية" },
    { id: "german", label: "لغة ألمانية" },
    { id: "math", label: "رياضيات" },
    { id: "science", label: "علوم" },
    { id: "physics", label: "فيزياء" },
    { id: "chemistry", label: "كيمياء" },
    { id: "biology", label: "أحياء" },
    { id: "geology", label: "جيولوجيا" },
    { id: "social", label: "دراسات اجتماعية" },
    { id: "history", label: "تاريخ" },
    { id: "geography", label: "جغرافيا" },
    { id: "philosophy", label: "فلسفة ومنطق" },
    { id: "psychology", label: "علم نفس واجتماع" },
    { id: "religion", label: "تربية دينية" },
    { id: "computer", label: "حاسب آلي وبرمجة" },
    { id: "other", label: "مادة تانية" },
] as const

export const GOVERNORATES = [
    "القاهرة", "الجيزة", "الإسكندرية", "القليوبية", "الشرقية", "الدقهلية", "الغربية", "المنوفية", "البحيرة", "كفر الشيخ",
    "دمياط", "بورسعيد", "الإسماعيلية", "السويس", "الفيوم", "بني سويف", "المنيا", "أسيوط", "سوهاج", "قنا",
    "الأقصر", "أسوان", "البحر الأحمر", "الوادي الجديد", "مطروح", "شمال سيناء", "جنوب سيناء", "خارج مصر",
] as const

export const TEACHING_MODES = [
    { id: "center", label: "سنتر / مجموعات" },
    { id: "online", label: "أونلاين" },
    { id: "both", label: "الاتنين" },
    { id: "school", label: "مدرسة بس" },
] as const

/** Students: same idea as teachers, but "my teacher sent me" is the most likely answer. */
export const STUDENT_HEARD_FROM = [
    { id: "my_teacher", label: "المستر بتاعي" },
    { id: "friend", label: "صاحبي" },
    { id: "facebook", label: "فيسبوك" },
    { id: "instagram", label: "إنستجرام" },
    { id: "tiktok", label: "تيك توك" },
    { id: "youtube", label: "يوتيوب" },
    { id: "other", label: "حاجة تانية" },
] as const

export const gradeLabel = (id?: string | null) => GRADES.find((g) => g.id === id)?.label || id || "—"
export const subjectLabel = (id?: string | null) => SUBJECTS.find((s) => s.id === id)?.label || "—"
export const modeLabel = (id?: string | null) => TEACHING_MODES.find((m) => m.id === id)?.label || "—"
