"use client"

import { useEffect, useMemo, useState } from "react"
import { Loader2, Star } from "lucide-react"
import { Input } from "@/components/ui/input"
import { HEARD_FROM, STUDENT_RANGES, rangeLabel, sourceLabel } from "@/lib/instructor-onboarding"
import { SOURCE_STYLE } from "@/components/brand-icons"
import { STUDENT_HEARD_FROM, gradeLabel, modeLabel } from "@/lib/signup-options"

type T = {
    uid: string
    name: string
    specialty: string | null
    subject: string | null
    grades_taught: string[]
    governorate: string | null
    teaching_mode: string | null
    email: string | null
    phone: string | null
    status: string | null
    students_range: string | null
    heard_from: string | null
    created_at: string | null
    visits: number
    last_seen: number | null
    tour_seen: boolean
    rating: { stars: number; text: string; at: number } | null
    rating_dismissals: number
}

const STATUS: Record<string, string> = { active: "مفعّل", pending: "مستني التفعيل", suspended: "موقوف", rejected: "مرفوض" }
const date = (v?: string | number | null) => (v ? new Date(v).toLocaleDateString("ar-EG", { dateStyle: "medium" }) : "—")

export default function InstructorInsightsPage() {
    const [rows, setRows] = useState<T[] | null>(null)
    const [students, setStudents] = useState<{ id: string; n: number }[]>([])
    const [error, setError] = useState("")
    const [source, setSource] = useState("all")
    const [range, setRange] = useState("all")
    const [q, setQ] = useState("")

    useEffect(() => {
        fetch("/api/admin/instructor-insights", { cache: "no-store" })
            .then(async (r) => {
                const d = await r.json().catch(() => ({}))
                if (!r.ok) throw new Error(d.error || "فشل التحميل")
                setRows(d.teachers)
                setStudents(d.students || [])
            })
            .catch((e) => setError(e.message))
    }, [])

    const stats = useMemo(() => {
        const all = rows || []
        const rated = all.filter((t) => t.rating)
        return {
            total: all.length,
            bySource: HEARD_FROM.map((s) => ({ ...s, n: all.filter((t) => t.heard_from === s.id).length })),
            unknownSource: all.filter((t) => !t.heard_from).length,
            byRange: STUDENT_RANGES.map((r) => ({ ...r, n: all.filter((t) => t.students_range === r.id).length })),
            rated: rated.length,
            avg: rated.length ? rated.reduce((a, t) => a + t.rating!.stars, 0) / rated.length : 0,
            dist: [5, 4, 3, 2, 1].map((s) => ({ s, n: rated.filter((t) => t.rating!.stars === s).length })),
            comments: rated.filter((t) => t.rating!.text).sort((a, b) => b.rating!.at - a.rating!.at),
            top: (key: (t: T) => string | null) =>
                Object.entries(all.reduce((m: Record<string, number>, t) => {
                    const k = key(t)
                    if (k) m[k] = (m[k] || 0) + 1
                    return m
                }, {}))
                    .sort((a, b) => b[1] - a[1])
                    .slice(0, 8),
        }
    }, [rows])

    if (error) return <div className="font-arabic p-10 text-center font-bold" dir="rtl">{error}</div>
    if (!rows) {
        return (
            <div className="flex justify-center p-24">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
        )
    }

    const maxSource = Math.max(1, ...stats.bySource.map((s) => s.n))
    const maxRange = Math.max(1, ...stats.byRange.map((s) => s.n))
    const shown = rows
        .filter((t) => (source === "all" || (source === "none" ? !t.heard_from : t.heard_from === source)) && (range === "all" || t.students_range === range) && (!q || `${t.name} ${t.email} ${t.phone} ${t.specialty} ${t.governorate || ""}`.includes(q.trim())))
        .sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")))

    return (
        <div className="font-arabic space-y-6" dir="rtl">
            <div>
                <h1 className="text-3xl font-black">المدرسين والطلاب جايين منين؟</h1>
                <p className="text-sm text-muted-foreground">إجاباتهم وقت التسجيل، عدد طلابهم، ونشاطهم وتقييمهم للمنصة. ({stats.total} مدرس)</p>
            </div>

            <div className="grid lg:grid-cols-3 gap-4">
                <div className="rounded-2xl border bg-card p-4 space-y-2.5">
                    <div className="font-black">عرفونا منين</div>
                    {stats.bySource.map((s) => {
                        const st = SOURCE_STYLE[s.id]
                        return (
                            <button key={s.id} onClick={() => setSource(source === s.id ? "all" : s.id)} className={`w-full flex items-center gap-2 rounded-lg p-1 text-right ${source === s.id ? "bg-primary/10" : "hover:bg-muted/50"}`}>
                                <span className={`h-7 w-7 shrink-0 rounded-lg flex items-center justify-center ${st.tint}`}>
                                    <st.Icon className="h-4 w-4" />
                                </span>
                                <span className="w-20 text-xs font-bold">{s.label}</span>
                                <span className="flex-1 h-2 rounded-full bg-muted overflow-hidden">
                                    <span className="block h-full rounded-full bg-primary/60" style={{ width: `${(s.n / maxSource) * 100}%` }} />
                                </span>
                                <span className="w-8 text-left text-xs font-black">{s.n}</span>
                            </button>
                        )
                    })}
                    {stats.unknownSource > 0 && (
                        <button onClick={() => setSource(source === "none" ? "all" : "none")} className="text-[11px] text-muted-foreground font-bold">
                            {stats.unknownSource} مدرس قديم لسه مجاوبش (هيتسألوا أول ما يدخلوا)
                        </button>
                    )}
                </div>

                <div className="rounded-2xl border bg-card p-4 space-y-2.5">
                    <div className="font-black">عدد طلابهم</div>
                    {stats.byRange.map((r) => (
                        <button key={r.id} onClick={() => setRange(range === r.id ? "all" : r.id)} className={`w-full flex items-center gap-2 rounded-lg p-1 text-right ${range === r.id ? "bg-primary/10" : "hover:bg-muted/50"}`}>
                            <span className="w-24 text-xs font-bold">{r.label}</span>
                            <span className="flex-1 h-2 rounded-full bg-muted overflow-hidden">
                                <span className="block h-full rounded-full bg-emerald-500/60" style={{ width: `${(r.n / maxRange) * 100}%` }} />
                            </span>
                            <span className="w-8 text-left text-xs font-black">{r.n}</span>
                        </button>
                    ))}
                </div>

                <div className="rounded-2xl border bg-card p-4 space-y-3">
                    <div className="font-black">تقييمهم للمنصة</div>
                    <div className="flex items-end gap-2">
                        <span className="text-4xl font-black">{stats.rated ? stats.avg.toFixed(1) : "—"}</span>
                        <span className="text-xs text-muted-foreground pb-1.5">من 5 • {stats.rated} تقييم</span>
                    </div>
                    {stats.dist.map((d) => (
                        <div key={d.s} className="flex items-center gap-2 text-xs">
                            <span className="w-8 font-bold flex items-center gap-0.5">
                                {d.s} <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                            </span>
                            <span className="flex-1 h-2 rounded-full bg-muted overflow-hidden">
                                <span className="block h-full rounded-full bg-amber-400" style={{ width: `${stats.rated ? (d.n / stats.rated) * 100 : 0}%` }} />
                            </span>
                            <span className="w-6 text-left font-black">{d.n}</span>
                        </div>
                    ))}
                </div>
            </div>

            <div className="grid lg:grid-cols-3 gap-4">
                {[
                    { title: "المواد", items: stats.top((t) => t.specialty) },
                    { title: "المحافظات", items: stats.top((t) => t.governorate) },
                    { title: "بيدرّسوا إزاي", items: stats.top((t) => (t.teaching_mode ? modeLabel(t.teaching_mode) : null)) },
                ].map((box) => (
                    <div key={box.title} className="rounded-2xl border bg-card p-4 space-y-2">
                        <div className="font-black">{box.title}</div>
                        {box.items.length === 0 ? (
                            <div className="text-xs text-muted-foreground">لسه مفيش بيانات (بتتجمع من المدرسين الجداد)</div>
                        ) : (
                            box.items.map(([k, n]) => (
                                <div key={k} className="flex items-center justify-between text-xs">
                                    <span className="font-bold">{k}</span>
                                    <span className="font-black">{n}</span>
                                </div>
                            ))
                        )}
                    </div>
                ))}
            </div>

            {students.some((s) => s.n > 0) && (
                <div className="rounded-2xl border bg-card p-4 space-y-2">
                    <div className="font-black">والطلاب عرفونا منين؟</div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                        {STUDENT_HEARD_FROM.map((s) => {
                            const st = SOURCE_STYLE[s.id]
                            return (
                                <div key={s.id} className="rounded-xl bg-muted/40 p-3 flex items-center gap-2">
                                    <span className={`h-8 w-8 rounded-lg flex items-center justify-center ${st.tint}`}>
                                        <st.Icon className="h-4 w-4" />
                                    </span>
                                    <div>
                                        <div className="text-lg font-black leading-none">{students.find((x) => x.id === s.id)?.n || 0}</div>
                                        <div className="text-[11px] font-bold text-muted-foreground">{s.label}</div>
                                    </div>
                                </div>
                            )
                        })}
                    </div>
                </div>
            )}

            {stats.comments.length > 0 && (
                <div className="rounded-2xl border bg-card p-4 space-y-2">
                    <div className="font-black">آراء المدرسين</div>
                    <div className="grid md:grid-cols-2 gap-2">
                        {stats.comments.slice(0, 20).map((t) => (
                            <div key={t.uid} className="rounded-xl bg-muted/40 p-3 text-sm space-y-1">
                                <div className="flex items-center justify-between gap-2 text-xs">
                                    <b>{t.name}</b>
                                    <span className="text-amber-500">{"★".repeat(t.rating!.stars)}<span className="text-muted-foreground/40">{"★".repeat(5 - t.rating!.stars)}</span></span>
                                </div>
                                <p className="whitespace-pre-wrap">{t.rating!.text}</p>
                                <div className="text-[11px] text-muted-foreground">{date(t.rating!.at)}</div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                    <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="دوّر بالاسم أو الإيميل أو الموبايل أو المادة أو المحافظة" className="max-w-sm" />
                    {(source !== "all" || range !== "all") && (
                        <button onClick={() => (setSource("all"), setRange("all"))} className="text-xs font-bold text-primary">
                            شيل الفلتر
                        </button>
                    )}
                    <span className="text-xs text-muted-foreground">{shown.length} مدرس</span>
                </div>
                <div className="rounded-2xl border bg-card overflow-x-auto">
                    <table className="w-full text-sm text-right">
                        <thead className="bg-muted/40 text-xs text-muted-foreground">
                            <tr>
                                <th className="p-3">المدرس</th>
                                <th className="p-3">التواصل</th>
                                <th className="p-3">عرفنا منين</th>
                                <th className="p-3">طلابه</th>
                                <th className="p-3">الحالة</th>
                                <th className="p-3">سجّل</th>
                                <th className="p-3">آخر دخول</th>
                                <th className="p-3">التقييم</th>
                            </tr>
                        </thead>
                        <tbody>
                            {shown.map((t) => {
                                const st = t.heard_from ? SOURCE_STYLE[t.heard_from] : null
                                return (
                                    <tr key={t.uid} className="border-t align-top">
                                        <td className="p-3">
                                            <div className="font-bold">{t.name}</div>
                                            <div className="text-xs text-muted-foreground">{t.specialty || "—"}</div>
                                            {t.grades_taught.length > 0 && <div className="text-[11px] text-muted-foreground">{t.grades_taught.map(gradeLabel).join("، ")}</div>}
                                            {(t.governorate || t.teaching_mode) && (
                                                <div className="text-[11px] text-muted-foreground">
                                                    {[t.governorate, t.teaching_mode ? modeLabel(t.teaching_mode) : null].filter(Boolean).join(" • ")}
                                                </div>
                                            )}
                                        </td>
                                        <td className="p-3 text-xs" dir="ltr">
                                            <div>{t.phone || "—"}</div>
                                            <div className="text-muted-foreground">{t.email || ""}</div>
                                        </td>
                                        <td className="p-3">
                                            {st ? (
                                                <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${st.tint}`}>
                                                    <st.Icon className="h-3.5 w-3.5" /> {sourceLabel(t.heard_from)}
                                                </span>
                                            ) : (
                                                <span className="text-xs text-muted-foreground">لسه</span>
                                            )}
                                        </td>
                                        <td className="p-3 text-xs font-bold">{rangeLabel(t.students_range)}</td>
                                        <td className="p-3 text-xs">{STATUS[t.status || ""] || t.status || "—"}</td>
                                        <td className="p-3 text-xs">{date(t.created_at)}</td>
                                        <td className="p-3 text-xs">
                                            {date(t.last_seen)}
                                            {t.visits > 0 && <div className="text-muted-foreground">{t.visits} زيارة</div>}
                                        </td>
                                        <td className="p-3 text-xs">
                                            {t.rating ? (
                                                <span className="text-amber-500 font-bold">{"★".repeat(t.rating.stars)}</span>
                                            ) : t.rating_dismissals ? (
                                                <span className="text-muted-foreground">أجّل {t.rating_dismissals} مرة</span>
                                            ) : (
                                                "—"
                                            )}
                                        </td>
                                    </tr>
                                )
                            })}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    )
}
