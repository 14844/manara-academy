"use client"

import { useCallback, useEffect, useState } from "react"
import { useParams } from "next/navigation"
import { CheckCircle2, ClipboardList, FileCheck2, GraduationCap, Loader2, Printer, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import type { ParentReport, ReportItem } from "@/lib/parent-report"

type Report = ParentReport & { student_name: string; instructor_name: string; note: string }

// dates arrive as Cairo calendar days, so read them as plain days wherever the parent is
const dayLabel = (d: string, today: string) => {
    if (!d) return ""
    const t = Date.parse(`${d}T00:00:00Z`)
    const diff = Math.round((Date.parse(`${today}T00:00:00Z`) - t) / 86400000)
    if (diff === 0) return "النهارده"
    if (diff === 1) return "امبارح"
    return new Date(t).toLocaleDateString("ar-EG", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" })
}

function Score({ score }: { score: number | null | undefined }) {
    if (score === undefined) return null
    if (score === null) return <span className="shrink-0 rounded-full bg-muted px-2.5 py-1 text-xs font-bold text-muted-foreground">مستني التصحيح</span>
    const tone = score >= 75 ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : score >= 50 ? "bg-amber-500/15 text-amber-800 dark:text-amber-300" : "bg-rose-500/10 text-rose-700 dark:text-rose-300"
    return <span className={`shrink-0 rounded-full px-2.5 py-1 text-sm font-bold tabular-nums ${tone}`}>{score}%</span>
}

function Row({ item, showCourse }: { item: ReportItem; showCourse: boolean }) {
    const Icon = item.kind === "lesson" ? CheckCircle2 : item.kind === "assignment" ? ClipboardList : FileCheck2
    const verb = item.kind === "lesson" ? "خلّص درس" : item.kind === "assignment" ? "سلّم واجب" : "امتحن"
    return (
        <li className="flex items-center gap-3 py-3">
            <Icon className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
            <div className="min-w-0 flex-1">
                <p className="break-words font-bold leading-snug">{item.title}</p>
                <p className="text-xs text-muted-foreground">
                    {verb}
                    {showCourse && ` في ${item.course}`}
                </p>
            </div>
            <Score score={item.score} />
        </li>
    )
}

export default function ParentReportPage() {
    const { token } = useParams<{ token: string }>()
    const [report, setReport] = useState<Report | null>(null)
    const [state, setState] = useState<"loading" | "ready" | "gone" | "offline">("loading")

    const load = useCallback(async () => {
        setState("loading")
        try {
            const res = await fetch(`/api/reports/${token}`, { cache: "no-store" })
            if (res.ok) {
                setReport(await res.json())
                setState("ready")
            } else setState(res.status === 404 ? "gone" : "offline")
        } catch {
            setState("offline")
        }
    }, [token])
    useEffect(() => {
        load()
    }, [load])

    if (state === "loading" && !report) {
        return (
            <div className="flex min-h-screen items-center justify-center" dir="rtl">
                <Loader2 className="h-7 w-7 animate-spin text-muted-foreground" aria-label="بنحمّل المتابعة" />
            </div>
        )
    }

    if (state === "gone" || !report) {
        return (
            <div className="flex min-h-screen items-center justify-center p-6 text-center font-arabic" dir="rtl">
                <div className="max-w-sm space-y-4">
                    <h1 className="text-2xl font-bold">{state === "gone" ? "اللينك ده مش شغال" : "الصفحة مفتحتش"}</h1>
                    <p className="leading-relaxed text-muted-foreground">
                        {state === "gone" ? "ممكن يكون المدرس غيّره أو الطالب مبقاش مشترك معاه. اطلب من المدرس اللينك الجديد." : "اتأكد من النت وجرّب تاني."}
                    </p>
                    {state !== "gone" && <Button onClick={load}>جرّب تاني</Button>}
                </div>
            </div>
        )
    }

    const manyCourses = report.courses.length > 1
    const today = report.days.find((d) => d.date === report.today)
    const earlier = report.days.filter((d) => d.date !== report.today)
    const todo = report.courses.flatMap((c) => c.todo.map((title) => ({ title, course: c.title })))

    return (
        <div className="min-h-screen bg-muted/30 px-4 py-6 font-arabic sm:py-10 print:bg-white print:py-0" dir="rtl">
            <main className="mx-auto max-w-2xl space-y-4">
                <header className="flex items-start justify-between gap-4 pb-2">
                    <div className="min-w-0">
                        <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                            <GraduationCap className="h-4 w-4" aria-hidden /> أكاديمية المنارة
                        </p>
                        <h1 className="mt-1 break-words text-2xl font-bold leading-snug sm:text-3xl">{report.student_name}</h1>
                        <p className="text-muted-foreground">متابعته مع {report.instructor_name}</p>
                    </div>
                    <div className="flex shrink-0 gap-2 print:hidden">
                        <Button variant="ghost" size="icon" className="h-11 w-11" onClick={load} disabled={state === "loading"} aria-label="تحديث">
                            <RefreshCw className={`h-5 w-5 ${state === "loading" ? "animate-spin" : ""}`} />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-11 w-11" onClick={() => window.print()} aria-label="طباعة">
                            <Printer className="h-5 w-5" />
                        </Button>
                    </div>
                </header>

                {report.note && (
                    <section className="rounded-2xl bg-amber-500/10 p-5">
                        <h2 className="text-sm font-bold text-amber-800 dark:text-amber-300">ملاحظة من المدرس</h2>
                        <p className="mt-1 whitespace-pre-wrap break-words leading-relaxed">{report.note}</p>
                    </section>
                )}

                <section className="rounded-2xl bg-card p-5 shadow-sm">
                    <h2 className="text-lg font-bold">النهارده</h2>
                    {today ? (
                        <ul className="divide-y">{today.items.map((item, i) => <Row key={i} item={item} showCourse={manyCourses} />)}</ul>
                    ) : (
                        <p className="mt-1 text-muted-foreground">لسه مفيش نشاط النهارده.</p>
                    )}
                </section>

                {todo.length > 0 && (
                    <section className="rounded-2xl bg-card p-5 shadow-sm">
                        <h2 className="text-lg font-bold">لسه ما سلّمش ({todo.length})</h2>
                        <ul className="mt-2 space-y-1.5">
                            {todo.slice(0, 6).map((t, i) => (
                                <li key={i} className="break-words">
                                    {t.title}
                                    {manyCourses && <span className="text-sm text-muted-foreground"> ({t.course})</span>}
                                </li>
                            ))}
                        </ul>
                        {todo.length > 6 && <p className="mt-2 text-sm text-muted-foreground">و{todo.length - 6} كمان</p>}
                    </section>
                )}

                <section className="space-y-4 rounded-2xl bg-card p-5 shadow-sm">
                    <h2 className="text-lg font-bold">وصل لفين</h2>
                    {report.courses.map((c, i) => (
                        <div key={i} className="space-y-2">
                            <div className="flex items-baseline justify-between gap-3">
                                <p className="min-w-0 break-words font-bold">{c.title}</p>
                                <p className="shrink-0 font-bold tabular-nums">{c.percent}%</p>
                            </div>
                            <Progress value={c.percent} className="h-2" aria-label={`تقدم ${c.title}`} />
                            <p className="text-sm text-muted-foreground">
                                خلّص {c.done} من {c.total} في الكورس دلوقتي
                                {c.paused && " • الاشتراك موقوف مؤقتاً من المدرس"}
                            </p>
                        </div>
                    ))}
                </section>

                {earlier.length > 0 && (
                    <section className="rounded-2xl bg-card p-5 shadow-sm">
                        <h2 className="text-lg font-bold">آخر أسبوعين</h2>
                        {earlier.map((d) => (
                            <div key={d.date} className="mt-4">
                                <h3 className="text-sm font-bold text-muted-foreground">{dayLabel(d.date, report.today)}</h3>
                                <ul className="divide-y">{d.items.map((item, i) => <Row key={i} item={item} showCourse={manyCourses} />)}</ul>
                            </div>
                        ))}
                    </section>
                )}

                {report.grades.length > 0 && (
                    <section className="rounded-2xl bg-card p-5 shadow-sm">
                        <h2 className="text-lg font-bold">كل الدرجات</h2>
                        <ul className="divide-y">
                            {report.grades.map((g, i) => (
                                <li key={i} className="flex items-center gap-3 py-3">
                                    <div className="min-w-0 flex-1">
                                        <p className="break-words font-bold leading-snug">{g.title}</p>
                                        <p className="text-xs text-muted-foreground">
                                            {dayLabel(g.date, report.today)}
                                            {manyCourses && ` • ${g.course}`}
                                        </p>
                                    </div>
                                    <Score score={g.score} />
                                </li>
                            ))}
                        </ul>
                    </section>
                )}

                <p className="pb-24 pt-2 text-center text-sm leading-relaxed text-muted-foreground">احتفظ باللينك ده: هو نفسه كل يوم، والصفحة بتتحدّث لوحدها.</p>
            </main>
        </div>
    )
}
