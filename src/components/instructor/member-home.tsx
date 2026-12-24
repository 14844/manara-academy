"use client"

import Link from "next/link"
import { BookOpen, ClipboardList, BarChart3, Coins, MessagesSquare, Ticket, TrendingUp, Users, Wallet } from "lucide-react"
import { useTeacher } from "@/components/instructor/teacher-context"
import { canOpenTeacherPage, departmentLabel } from "@/lib/team-departments"

const LINKS = [
    { href: "/instructor/requests", label: "طلبات الطلاب", desc: "استلم الطلبات ورد عليها", icon: MessagesSquare, tint: "bg-sky-500/10 text-sky-600 dark:text-sky-300" },
    { href: "/instructor/grading", label: "تصحيح الإجابات", desc: "الأسئلة المقالية المستنية تصحيح", icon: ClipboardList, tint: "bg-violet-500/10 text-violet-600 dark:text-violet-300" },
    { href: "/instructor/reports", label: "تقارير أولياء الأمور", desc: "ابعت لكل ولي أمر مستوى ابنه", icon: BarChart3, tint: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-300" },
    { href: "/instructor/students", label: "الطلاب", desc: "ملفات الطلاب والاستبعاد", icon: Users, tint: "bg-amber-500/10 text-amber-600 dark:text-amber-300" },
    { href: "/instructor/courses", label: "الكورسات", desc: "الدروس والملفات والأسئلة", icon: BookOpen, tint: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-300" },
    { href: "/instructor/earnings", label: "الأرباح", desc: "المبيعات ونصيب المدرس", icon: Coins, tint: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-300" },
    { href: "/instructor/withdrawals", label: "طلبات السحب", desc: "متابعة السحب من غير طلبه", icon: Wallet, tint: "bg-sky-500/10 text-sky-600 dark:text-sky-300" },
    { href: "/instructor/coupons", label: "الكوبونات", desc: "اعمل كوبون أو وقفه", icon: Ticket, tint: "bg-rose-500/10 text-rose-600 dark:text-rose-300" },
    { href: "/instructor/analytics", label: "الإحصائيات", desc: "أرقام الكورسات", icon: TrendingUp, tint: "bg-violet-500/10 text-violet-600 dark:text-violet-300" },
]

/** Home of a team member: only the pages of his departments. */
export function MemberHome() {
    const { me } = useTeacher()
    if (!me) return null
    return (
        <div className="space-y-6 font-arabic">
            <div className="space-y-2">
                <h2 className="text-2xl font-bold sm:text-3xl">أهلاً {me.name} 👋</h2>
                <p className="text-muted-foreground">إنت في تيم مستر {me.instructorName}</p>
                <div className="flex flex-wrap gap-1.5">
                    {me.departments.map((d) => (
                        <span key={d} className="rounded-full bg-primary/10 px-3 py-1 text-xs font-bold text-primary">
                            {departmentLabel(d)}
                        </span>
                    ))}
                </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {LINKS.filter((l) => canOpenTeacherPage(l.href, me.departments)).map((l) => (
                    <Link key={l.href} href={l.href} className="flex items-center gap-4 rounded-2xl border bg-card p-5 transition hover:border-primary/40 hover:shadow-md">
                        <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${l.tint}`}>
                            <l.icon className="h-6 w-6" />
                        </span>
                        <span className="min-w-0">
                            <span className="block font-bold">{l.label}</span>
                            <span className="block text-sm text-muted-foreground">{l.desc}</span>
                        </span>
                    </Link>
                ))}
            </div>
        </div>
    )
}
