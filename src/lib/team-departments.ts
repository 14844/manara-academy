/**
 * Teacher team departments (client & server safe).
 * One role ("teacher_assistant"); a member works in one or more departments and can do everything in them.
 * Owner-only (never a department): withdrawing money, payout number, plan, managing the team, deleting a course.
 */
export const TEAM_DEPARTMENTS = [
    { id: "content", label: "إدارة المحتوى", desc: "يضيف ويعدّل الدروس والملفات والأسئلة والكورسات" },
    { id: "grading", label: "تصحيح وتقارير", desc: "يصحح المقالي ويبعت تقارير أولياء الأمور" },
    { id: "students", label: "متابعة الطلاب", desc: "يشوف ملفات الطلاب ويستبعد أو يرجّع طالب" },
    { id: "support", label: "دعم المستر", desc: "يستلم طلبات الطلاب ويرد عليها ويقفلها" },
    { id: "finance", label: "المالية", desc: "يشوف الأرباح والمبيعات ويدير الكوبونات. مايقدرش يسحب" },
] as const

export type TeamDepartment = (typeof TEAM_DEPARTMENTS)[number]["id"]

export const isDepartment = (v: unknown): v is TeamDepartment => TEAM_DEPARTMENTS.some((d) => d.id === v)
export const departmentLabel = (id: string) => TEAM_DEPARTMENTS.find((d) => d.id === id)?.label || id

/** Teacher pages a member may open, and the departments that open each one. Anything else is teacher only. */
const PAGE_DEPARTMENTS: { href: string; departments: TeamDepartment[] }[] = [
    { href: "/instructor/courses", departments: ["content"] },
    { href: "/instructor/students", departments: ["students"] },
    { href: "/instructor/requests", departments: ["support"] },
    { href: "/instructor/grading", departments: ["grading"] },
    { href: "/instructor/reports", departments: ["grading"] },
    { href: "/instructor/analytics", departments: ["finance"] },
    { href: "/instructor/coupons", departments: ["finance"] },
    { href: "/instructor/earnings", departments: ["finance"] },
    { href: "/instructor/withdrawals", departments: ["finance"] },
]

export function canOpenTeacherPage(path: string, departments: readonly string[]): boolean {
    if (path === "/instructor") return true
    const page = PAGE_DEPARTMENTS.find((p) => path === p.href || path.startsWith(p.href + "/"))
    return !!page && page.departments.some((d) => departments.includes(d))
}

/** GET /api/instructor/me */
export interface TeacherMe {
    uid: string
    name: string
    isOwner: boolean
    instructorId: string
    instructorName: string
    departments: TeamDepartment[]
}
