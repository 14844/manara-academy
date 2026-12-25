"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { Loader2, Inbox, AlarmClock, CheckCircle2 } from "lucide-react"
import { categoryLabel } from "@/lib/ticket-categories"
import { useTeacher } from "@/components/instructor/teacher-context"

type Req = {
    id: string
    number: number
    status: string
    owner: string
    category: string
    name: string
    course_title?: string
    transferred_at: number
    transferred_by_name?: string
    transfer_note?: string | null
    instructor_due_at?: number
    instructor_first_reply_at?: number | null
    outcome?: string | null
    closed_at?: number | null
    closed_by_name?: string | null
    overdue: boolean
    assignee_id?: string | null
    assignee_name?: string | null
}
type Stats = { incoming: number; solved: number; late: number; members: { uid: string; name: string; holding: number; today: number; solved: number; reply_min: number | null }[] }

const ago = (ms: number) => {
    const m = Math.max(0, Math.round((Date.now() - ms) / 60000))
    return m < 60 ? `${m} دقيقة` : m < 2880 ? `${Math.round(m / 60)} ساعة` : `${Math.round(m / 1440)} يوم`
}

export default function InstructorRequests() {
    const [rows, setRows] = useState<Req[] | null>(null)
    const [tab, setTab] = useState<"open" | "done" | "returned">("open")
    const [stats, setStats] = useState<Stats | null>(null)
    const [hasTeam, setHasTeam] = useState(false)
    const [holder, setHolder] = useState("all")
    const { me } = useTeacher()

    useEffect(() => {
        const load = () =>
            fetch("/api/instructor/requests", { cache: "no-store" })
                .then((r) => r.json())
                .then((d) => {
                    setRows(d.requests || [])
                    setStats(d.stats || null)
                    setHasTeam(!!d.hasTeam)
                })
                .catch(() => setRows([]))
        load()
        const i = setInterval(load, 15000)
        return () => clearInterval(i)
    }, [])

    if (!rows) {
        return (
            <div className="flex justify-center p-24">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
        )
    }

    const open = rows.filter((r) => r.owner === "instructor" && r.status !== "closed").sort((a, b) => a.transferred_at - b.transferred_at)
    const done = rows.filter((r) => r.status === "closed" && r.owner === "instructor")
    const returned = rows.filter((r) => r.owner !== "instructor")
    const openShown = open.filter((r) => holder === "all" || (holder === "free" ? !r.assignee_id : r.assignee_id === holder))
    const list = tab === "open" ? openShown : tab === "done" ? done : returned

    return (
        <div className="font-arabic space-y-5" dir="rtl">
            <div>
                <h1 className="text-2xl font-black">طلبات الطلاب</h1>
                <p className="text-sm text-muted-foreground">شكاوى الطلاب اللي دعم المنصة حوّلها. الرد في نفس المحادثة خلال 24 ساعة، ولو الطلب مش تبعكم رجّعوه للمنصة.</p>
            </div>

            {stats && (
                <div className="rounded-2xl border bg-card">
                    <div className="grid grid-cols-3 divide-x divide-x-reverse text-center">
                        {[
                            ["وصل النهارده", stats.incoming, ""],
                            ["اتحل النهارده", stats.solved, "text-emerald-600 dark:text-emerald-400"],
                            ["متأخر عن 24 ساعة", stats.late, stats.late ? "text-rose-600 dark:text-rose-400" : ""],
                        ].map(([label, n, tone]) => (
                            <div key={label} className="p-4">
                                <div className={`text-2xl font-black ${tone}`}>{n}</div>
                                <div className="text-xs text-muted-foreground">{label}</div>
                            </div>
                        ))}
                    </div>
                    {stats.members.length > 0 && (
                        <div className="overflow-x-auto border-t">
                            <table className="w-full min-w-[460px] text-sm">
                                <thead className="text-xs text-muted-foreground">
                                    <tr>
                                        <th className="p-3 text-right">مين</th>
                                        <th className="p-3 text-center">معاه دلوقتي</th>
                                        <th className="p-3 text-center">حل النهارده</th>
                                        <th className="p-3 text-center">إجمالي المحلول</th>
                                        <th className="p-3 text-center">متوسط أول رد</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {stats.members.map((m) => (
                                        <tr key={m.uid} className="border-t">
                                            <td className="p-3 font-bold">{m.uid === me?.uid ? "إنت" : m.name}</td>
                                            <td className="p-3 text-center">{m.holding}</td>
                                            <td className="p-3 text-center font-bold text-emerald-600 dark:text-emerald-400">{m.today}</td>
                                            <td className="p-3 text-center">{m.solved}</td>
                                            <td className="p-3 text-center">{m.reply_min == null ? "—" : m.reply_min < 60 ? `${m.reply_min} دقيقة` : `${Math.round(m.reply_min / 60)} ساعة`}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            )}

            <div className="grid grid-cols-3 gap-3">
                {[
                    { k: "open", label: "مفتوحة", n: open.length, tone: "bg-amber-500/10 text-amber-700 dark:text-amber-300" },
                    { k: "done", label: "اتقفلت", n: done.length, tone: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" },
                    { k: "returned", label: "رجعت للمنصة", n: returned.length, tone: "bg-muted text-foreground" },
                ].map((c) => (
                    <button key={c.k} onClick={() => setTab(c.k as any)} className={`rounded-2xl p-4 text-right ${c.tone} ${tab === c.k ? "ring-2 ring-primary/60" : ""}`}>
                        <div className="text-2xl font-black">{c.n}</div>
                        <div className="text-xs font-bold">{c.label}</div>
                    </button>
                ))}
            </div>

            {tab === "open" && hasTeam && open.length > 0 && (
                <div className="flex flex-wrap gap-2">
                    {[
                        ["all", "الكل"],
                        ["free", `محدش استلمها (${open.filter((r) => !r.assignee_id).length})`],
                        ["me", `معايا (${open.filter((r) => r.assignee_id === me?.uid).length})`],
                    ].map(([k, label]) => {
                        const v = k === "me" ? me?.uid || "me" : k
                        return (
                            <button key={k} onClick={() => setHolder(v)} className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${holder === v ? "bg-primary text-primary-foreground" : "bg-muted hover:bg-muted/70"}`}>
                                {label}
                            </button>
                        )
                    })}
                </div>
            )}

            {list.length === 0 ? (
                <div className="rounded-2xl border bg-card p-12 text-center text-muted-foreground">
                    <Inbox className="h-10 w-10 mx-auto mb-2 opacity-40" />
                    <p className="font-bold">{tab === "open" ? "مفيش طلبات مستنية 👌" : "مفيش حاجة هنا"}</p>
                </div>
            ) : (
                <div className="space-y-2">
                    {list.map((r) => (
                        <Link
                            key={r.id}
                            href={`/instructor/requests/${r.id}`}
                            className={`block rounded-2xl border border-s-4 bg-card p-4 hover:shadow-sm transition ${
                                r.status === "closed" || r.owner !== "instructor" ? "border-s-muted" : r.overdue ? "border-s-rose-400 bg-rose-500/5" : r.instructor_first_reply_at ? "border-s-emerald-400" : "border-s-amber-400"
                            }`}
                        >
                            <div className="flex items-start justify-between gap-3 flex-wrap">
                                <div className="min-w-0">
                                    <div className="font-black">
                                        #{r.number} • {r.name} <span className="text-xs font-bold text-muted-foreground">• {categoryLabel(r.category)}</span>
                                    </div>
                                    <div className="text-xs text-muted-foreground mt-0.5">
                                        {r.course_title} • حوّلها {r.transferred_by_name || "دعم المنصة"} من {ago(r.transferred_at)}
                                    </div>
                                    {hasTeam && r.owner === "instructor" && r.status !== "closed" && (
                                        <div className={`mt-1 text-xs font-bold ${r.assignee_id ? "text-foreground" : "text-amber-700 dark:text-amber-300"}`}>{r.assignee_id ? (r.assignee_id === me?.uid ? "معاك إنت" : `مع ${r.assignee_name}`) : "محدش استلمه لسه"}</div>
                                    )}
                                    {r.transfer_note && <div className="text-xs mt-1.5 bg-muted/60 rounded-lg px-2 py-1 inline-block">{r.transfer_note}</div>}
                                </div>
                                <span
                                    className={`shrink-0 text-[11px] font-black rounded-full px-2.5 py-1 flex items-center gap-1 ${
                                        r.status === "closed"
                                            ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                            : r.owner !== "instructor"
                                              ? "bg-muted"
                                              : r.overdue
                                                ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                                                : r.instructor_first_reply_at
                                                  ? "bg-sky-500/10 text-sky-700 dark:text-sky-300"
                                                  : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                                    }`}
                                >
                                    {r.status === "closed" ? (
                                        <>
                                            <CheckCircle2 className="h-3 w-3" /> {r.outcome === "unsolved" ? "اتقفلت من غير حل" : "اتحلت"}
                                        </>
                                    ) : r.owner !== "instructor" ? (
                                        "مع دعم المنصة"
                                    ) : r.overdue ? (
                                        <>
                                            <AlarmClock className="h-3 w-3" /> عدّت 24 ساعة من غير رد
                                        </>
                                    ) : r.instructor_first_reply_at ? (
                                        "اترد عليه، مستني الطالب"
                                    ) : (
                                        <>
                                            <AlarmClock className="h-3 w-3" /> مستني رد
                                        </>
                                    )}
                                </span>
                            </div>
                        </Link>
                    ))}
                </div>
            )}
        </div>
    )
}
