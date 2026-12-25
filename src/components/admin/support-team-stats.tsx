"use client"

import { useCallback, useEffect, useState } from "react"
import { Loader2, Headset, MessageSquareQuote } from "lucide-react"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"

type Member = {
    id: string
    name: string
    handled: number
    closed: number
    open_now: number
    solved_pct: number | null
    pickup_min: number | null
    reply_min: number | null
    resolve_min: number | null
    rating: number | null
    rating_count: number
    rating_student: number | null
    rating_student_count: number
    rating_teacher: number | null
    rating_teacher_count: number
    dist: number[]
    comments: { stars: number; text: string; by_role: string; number: number; at: number }[]
}
type Data = {
    days: number
    summary: { tickets: number; closed: number; rated: number; rating: number | null; reply_min: number | null; teacher_closed_rating: number | null; teacher_closed_count: number }
    members: Member[]
}

export const fmtMin = (m: number | null) => {
    if (m == null) return "—"
    if (m < 1) return "أقل من دقيقة"
    if (m < 60) return `${m} د`
    if (m < 60 * 24) return `${Math.floor(m / 60)} س${m % 60 ? ` ${m % 60} د` : ""}`
    return `${Math.round(m / 60 / 24)} يوم`
}
// soft tints, by how good the number is
const starTone = (r: number | null) => (r == null ? "bg-muted text-muted-foreground" : r >= 4.5 ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : r >= 3.5 ? "bg-sky-500/15 text-sky-700 dark:text-sky-300" : r >= 2.5 ? "bg-amber-500/15 text-amber-700 dark:text-amber-300" : "bg-rose-500/15 text-rose-700 dark:text-rose-300")
const speedTone = (m: number | null) => (m == null ? "" : m <= 15 ? "text-emerald-700 dark:text-emerald-400" : m <= 60 ? "text-sky-700 dark:text-sky-400" : m <= 240 ? "text-amber-700 dark:text-amber-400" : "text-rose-700 dark:text-rose-400")

function Stars({ r, n }: { r: number | null; n: number }) {
    return (
        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${starTone(r)}`}>
            ⭐ {r ?? "—"} <span className="font-normal opacity-70">({n})</span>
        </span>
    )
}

/** Admin → فريق العمل: how each support member is doing, from the tickets and the ratings customers gave. */
export function SupportTeamStats() {
    const [days, setDays] = useState(30)
    const [data, setData] = useState<Data | null>(null)
    const [loading, setLoading] = useState(true)
    const [open, setOpen] = useState<Member | null>(null)
    const [who, setWho] = useState<"all" | "student" | "instructor">("all")

    const load = useCallback(async (d: number) => {
        setLoading(true)
        try {
            const res = await fetch(`/api/admin/team/support-stats?days=${d}`)
            if (res.ok) setData(await res.json())
        } finally {
            setLoading(false)
        }
    }, [])
    useEffect(() => {
        load(days)
    }, [days, load])

    const s = data?.summary
    return (
        <section className="rounded-2xl border bg-card p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-black flex items-center gap-2">
                    <Headset className="h-5 w-5 text-primary" /> أداء فريق الدعم وتقييماته
                </h2>
                <div className="flex gap-1">
                    {[7, 30, 90, 365].map((d) => (
                        <button key={d} onClick={() => setDays(d)} className={`rounded-full px-3 py-1 text-xs font-bold ${days === d ? "bg-primary text-primary-foreground" : "bg-muted hover:bg-muted/70"}`}>
                            {d === 365 ? "سنة" : `${d} يوم`}
                        </button>
                    ))}
                </div>
            </div>

            {loading && !data ? (
                <div className="py-10 flex justify-center">
                    <Loader2 className="h-6 w-6 animate-spin text-primary" />
                </div>
            ) : !data ? (
                <p className="text-sm text-muted-foreground">مقدرناش نحمّل الأرقام، جرّب تحديث.</p>
            ) : (
                <>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                        <Tile label="التذاكر" value={`${s!.tickets}`} sub={`${s!.closed} اتقفلت`} />
                        <Tile label="متوسط التقييم" value={s!.rating == null ? "—" : `⭐ ${s!.rating}`} sub={`${s!.rated} تقييم`} tone={starTone(s!.rating)} />
                        <Tile label="متوسط سرعة أول رد" value={fmtMin(s!.reply_min)} sub="من وقت ما العضو استلم" />
                        <Tile label="طلبات اتقفلت عند المدرسين" value={s!.teacher_closed_rating == null ? "—" : `⭐ ${s!.teacher_closed_rating}`} sub={`${s!.teacher_closed_count} تقييم`} />
                    </div>

                    <div className="flex items-center gap-2 text-xs">
                        <span className="font-bold text-muted-foreground">التقييم من:</span>
                        {(
                            [
                                ["all", "الكل"],
                                ["student", "🎓 الطلاب"],
                                ["instructor", "🧑‍🏫 المدرسين"],
                            ] as const
                        ).map(([k, l]) => (
                            <button key={k} onClick={() => setWho(k)} className={`rounded-full px-3 py-1 font-bold ${who === k ? "bg-primary text-primary-foreground" : "bg-muted hover:bg-muted/70"}`}>
                                {l}
                            </button>
                        ))}
                    </div>

                    {data.members.length === 0 ? (
                        <p className="text-sm text-muted-foreground py-6 text-center">مفيش تذاكر في الفترة دي.</p>
                    ) : (
                        <div className="overflow-x-auto -mx-1">
                            <table className="w-full text-sm min-w-[760px]">
                                <thead>
                                    <tr className="text-xs text-muted-foreground text-right">
                                        <th className="p-2 font-bold">العضو</th>
                                        <th className="p-2 font-bold">التقييم</th>
                                        <th className="p-2 font-bold">مسك</th>
                                        <th className="p-2 font-bold">قفل</th>
                                        <th className="p-2 font-bold">اتحلت</th>
                                        <th className="p-2 font-bold">سرعة الاستلام</th>
                                        <th className="p-2 font-bold">سرعة أول رد</th>
                                        <th className="p-2 font-bold">مدة الحل</th>
                                        <th className="p-2 font-bold">معاه دلوقتي</th>
                                        <th className="p-2" />
                                    </tr>
                                </thead>
                                <tbody className="divide-y">
                                    {data.members.map((m) => {
                                        const r = who === "student" ? [m.rating_student, m.rating_student_count] : who === "instructor" ? [m.rating_teacher, m.rating_teacher_count] : [m.rating, m.rating_count]
                                        return (
                                            <tr key={m.id} className="hover:bg-muted/40">
                                                <td className="p-2 font-bold">{m.name}</td>
                                                <td className="p-2">
                                                    <Stars r={r[0] as number | null} n={r[1] as number} />
                                                </td>
                                                <td className="p-2">{m.handled}</td>
                                                <td className="p-2">{m.closed}</td>
                                                <td className="p-2">{m.solved_pct == null ? "—" : `${m.solved_pct}%`}</td>
                                                <td className={`p-2 font-bold ${speedTone(m.pickup_min)}`}>{fmtMin(m.pickup_min)}</td>
                                                <td className={`p-2 font-bold ${speedTone(m.reply_min)}`}>{fmtMin(m.reply_min)}</td>
                                                <td className="p-2">{fmtMin(m.resolve_min)}</td>
                                                <td className="p-2">{m.open_now}</td>
                                                <td className="p-2">
                                                    <button onClick={() => setOpen(m)} className="rounded-full bg-primary/10 text-primary px-3 py-1 text-xs font-bold hover:bg-primary/15">
                                                        التفاصيل
                                                    </button>
                                                </td>
                                            </tr>
                                        )
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                    <p className="text-[11px] text-muted-foreground leading-relaxed">
                        سرعة الاستلام = الشكوى استنت قد إيه لحد ما العضو مسكها بنفسه. سرعة أول رد = من وقت ما مسكها لحد أول رسالة منه. التقييم بيتحسب للي قفل الشكوى. سرعة الرد بتتسجل من النهارده، فالتذاكر القديمة مش داخلة فيها.
                    </p>
                </>
            )}

            <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
                <DialogContent className="font-arabic sm:max-w-xl w-[calc(100%-1.5rem)] max-h-[85vh] overflow-y-auto" dir="rtl">
                    {open && (
                        <>
                            <DialogHeader>
                                <DialogTitle className="text-xl">{open.name}</DialogTitle>
                            </DialogHeader>
                            <div className="grid grid-cols-3 gap-2">
                                <Tile label="الكل" value={open.rating == null ? "—" : `⭐ ${open.rating}`} sub={`${open.rating_count} تقييم`} tone={starTone(open.rating)} />
                                <Tile label="من الطلاب" value={open.rating_student == null ? "—" : `⭐ ${open.rating_student}`} sub={`${open.rating_student_count} تقييم`} tone={starTone(open.rating_student)} />
                                <Tile label="من المدرسين" value={open.rating_teacher == null ? "—" : `⭐ ${open.rating_teacher}`} sub={`${open.rating_teacher_count} تقييم`} tone={starTone(open.rating_teacher)} />
                            </div>
                            <div className="space-y-1.5">
                                {[5, 4, 3, 2, 1].map((n) => {
                                    const c = open.dist[n - 1]
                                    const pct = open.rating_count ? Math.round((c / open.rating_count) * 100) : 0
                                    return (
                                        <div key={n} className="flex items-center gap-2 text-xs">
                                            <span className="w-10 shrink-0">{n} ⭐</span>
                                            <div className="flex-1 h-2.5 rounded-full bg-muted overflow-hidden">
                                                <div className={`h-full rounded-full ${n >= 4 ? "bg-emerald-400" : n === 3 ? "bg-amber-400" : "bg-rose-400"}`} style={{ width: `${pct}%` }} />
                                            </div>
                                            <span className="w-14 shrink-0 text-muted-foreground">
                                                {c} ({pct}%)
                                            </span>
                                        </div>
                                    )
                                })}
                            </div>
                            <div className="grid grid-cols-3 gap-2">
                                <Tile label="سرعة الاستلام" value={fmtMin(open.pickup_min)} />
                                <Tile label="سرعة أول رد" value={fmtMin(open.reply_min)} />
                                <Tile label="مدة الحل" value={fmtMin(open.resolve_min)} />
                            </div>
                            <div className="space-y-2">
                                <h3 className="font-black text-sm flex items-center gap-1.5">
                                    <MessageSquareQuote className="h-4 w-4 text-primary" /> كلام العملاء
                                </h3>
                                {open.comments.length === 0 ? (
                                    <p className="text-xs text-muted-foreground">محدش كتب تعليق لسه.</p>
                                ) : (
                                    open.comments.map((c, i) => (
                                        <div key={i} className="rounded-xl bg-muted/50 p-2.5 text-xs space-y-1">
                                            <div className="flex items-center justify-between gap-2">
                                                <span>{"⭐".repeat(c.stars)}</span>
                                                <span className="text-muted-foreground">
                                                    {c.by_role === "instructor" ? "🧑‍🏫 مدرس" : "🎓 طالب"} • تذكرة #{c.number} • {new Date(c.at).toLocaleDateString("ar-EG")}
                                                </span>
                                            </div>
                                            <p className="leading-relaxed">{c.text}</p>
                                        </div>
                                    ))
                                )}
                            </div>
                        </>
                    )}
                </DialogContent>
            </Dialog>
        </section>
    )
}

function Tile({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: string }) {
    return (
        <div className={`rounded-xl p-3 ${tone || "bg-muted/50"}`}>
            <div className="text-[11px] font-bold opacity-80">{label}</div>
            <div className="text-lg font-black">{value}</div>
            {sub && <div className="text-[11px] opacity-70">{sub}</div>}
        </div>
    )
}
