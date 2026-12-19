"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { Loader2, Inbox, AlarmClock, CheckCircle2 } from "lucide-react"
import { categoryLabel } from "@/lib/ticket-categories"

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
}

const ago = (ms: number) => {
    const m = Math.max(0, Math.round((Date.now() - ms) / 60000))
    return m < 60 ? `${m} دقيقة` : m < 2880 ? `${Math.round(m / 60)} ساعة` : `${Math.round(m / 1440)} يوم`
}

export default function InstructorRequests() {
    const [rows, setRows] = useState<Req[] | null>(null)
    const [tab, setTab] = useState<"open" | "done" | "returned">("open")

    useEffect(() => {
        const load = () =>
            fetch("/api/instructor/requests", { cache: "no-store" })
                .then((r) => r.json())
                .then((d) => setRows(d.requests || []))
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
    const list = tab === "open" ? open : tab === "done" ? done : returned

    return (
        <div className="font-arabic space-y-5" dir="rtl">
            <div>
                <h1 className="text-2xl font-black">طلبات الطلاب</h1>
                <p className="text-sm text-muted-foreground">شكاوى طلابك اللي دعم المنصة حوّلها ليك. رد عليهم في نفس المحادثة خلال 24 ساعة، ولو الطلب مش تبعك رجّعه للمنصة.</p>
            </div>

            <div className="grid grid-cols-3 gap-3">
                {[
                    { k: "open", label: "مستنية ردك", n: open.length, tone: "bg-amber-500/10 text-amber-700 dark:text-amber-300" },
                    { k: "done", label: "اتقفلت", n: done.length, tone: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" },
                    { k: "returned", label: "رجّعتها للمنصة", n: returned.length, tone: "bg-muted text-foreground" },
                ].map((c) => (
                    <button key={c.k} onClick={() => setTab(c.k as any)} className={`rounded-2xl p-4 text-right ${c.tone} ${tab === c.k ? "ring-2 ring-primary/60" : ""}`}>
                        <div className="text-2xl font-black">{c.n}</div>
                        <div className="text-xs font-bold">{c.label}</div>
                    </button>
                ))}
            </div>

            {list.length === 0 ? (
                <div className="rounded-2xl border bg-card p-12 text-center text-muted-foreground">
                    <Inbox className="h-10 w-10 mx-auto mb-2 opacity-40" />
                    <p className="font-bold">{tab === "open" ? "مفيش طلبات مستنياك 👌" : "مفيش حاجة هنا"}</p>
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
                                        "رديت، مستني الطالب"
                                    ) : (
                                        <>
                                            <AlarmClock className="h-3 w-3" /> مستنية ردك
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
