"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { Loader2, Phone, User, Clock, MessageCircleWarning } from "lucide-react"
import { toast } from "sonner"
import { Input } from "@/components/ui/input"
import { INSTRUCTOR_TICKET_CATEGORIES, STUDENT_TICKET_CATEGORIES, categoryLabel, deptLabel, type TicketStatus } from "@/lib/ticket-categories"

type Row = {
    id: string
    number: number
    status: TicketStatus
    category: string
    name: string
    phone: string
    subject: string
    assignee_id: string | null
    assignee_name: string | null
    created_at: number
    closed_at: number | null
    closed_by_name: string | null
    outcome: "solved" | "unsolved" | null
    last_customer_at: number | null
    last_agent_at: number | null
    dept?: string | null
    owner?: "platform" | "instructor"
    user_role?: string | null
    account_stopped?: boolean
    instructor_name?: string | null
    course_title?: string | null
    transferred_by_name?: string | null
    credit?: { uid: string } | null
    instructor_first_reply_at?: number | null
    overdue?: boolean
}
type Teacher = { uid: string; name: string; open: number; overdue: number; closed: number; returned: number; avg_reply_min: number | null }

const ago =(ms: number) => {
    const m = Math.max(0, Math.round((Date.now() - ms) / 60000))
    if (m < 60) return `من ${m} دقيقة`
    const h = Math.round(m / 60)
    if (h < 48) return `من ${h} ساعة`
    return `من ${Math.round(h / 24)} يوم`
}

/** How long the customer has been waiting (from when the ticket was opened). */
// soft tints (readable in light and dark mode): tile = filled summary box, strip = side accent on ticket cards
const AGES = [
    { k: "fresh", label: "أقل من ساعة", max: 60, tile: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300", strip: "border-s-emerald-500", badge: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
    { k: "warm", label: "من ساعة لـ 4 ساعات", max: 240, tile: "bg-amber-500/10 text-amber-700 dark:text-amber-300", strip: "border-s-amber-500", badge: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
    { k: "late", label: "من 4 لـ 24 ساعة", max: 1440, tile: "bg-orange-500/10 text-orange-700 dark:text-orange-300", strip: "border-s-orange-500", badge: "bg-orange-500/15 text-orange-700 dark:text-orange-300" },
    { k: "overdue", label: "أكتر من يوم", max: Infinity, tile: "bg-rose-500/15 text-rose-700 dark:text-rose-300", strip: "border-s-rose-500", badge: "bg-rose-500/20 text-rose-700 dark:text-rose-300" },
] as const
const ageOf = (r: { created_at: number }) => {
    const mins = (Date.now() - r.created_at) / 60000
    return AGES.find((a) => mins < a.max)!
}
const waited = (ms: number) => {
    const m = Math.max(0, Math.floor((Date.now() - ms) / 60000))
    if (m < 60) return `${m} دقيقة`
    const h = Math.floor(m / 60)
    if (h < 24) return `${h} ساعة${m % 60 ? ` و${m % 60} دقيقة` : ""}`
    const d = Math.floor(h / 24)
    return `${d} يوم${h % 24 ? ` و${h % 24} ساعة` : ""}`
}

type Tab = "open" | "mine" | "in_progress" | "teacher" | "closed"
type Member = { uid: string; name: string; role: string; active: number; today: number; yesterday: number; before: number; total: number; transferred: number }

export default function TicketsPage() {
    const [rows, setRows] = useState<Row[]>([])
    const [me, setMe] = useState<string | null>(null)
    const [isAdmin, setIsAdmin] = useState(false)
    // finance, content, marketing: the page shows only what support handed to them
    const [dept, setDept] = useState<string | null>(null)
    const [team, setTeam] = useState<Member[]>([])
    const [teachers, setTeachers] = useState<Teacher[]>([])
    const [member, setMember] = useState<string>("all")
    const [loading, setLoading] = useState(true)
    const [tab, setTab] = useState<Tab>("open")
    const [cat, setCat] = useState("all")
    const [q, setQ] = useState("")
    const [age, setAge] = useState<string>("all")
    // ticket type: from a student (or visitor) or from a teacher
    const [who, setWho] = useState<"all" | "student" | "instructor">("all")
    const ofWho = (r: Row) => who === "all" || (who === "instructor" ? r.user_role === "instructor" : r.user_role !== "instructor")

    // everyone in support follows every ticket; a member also gets the ones he holds in their own tab
    const TABS: { k: Tab; label: string; color: string }[] = [
        { k: "open", label: "محدش استلمها", color: "text-red-600" },
        ...(isAdmin ? [] : [{ k: "mine" as Tab, label: "معايا", color: "text-primary" }]),
        { k: "in_progress", label: isAdmin ? "شغالين عليها" : "مع زمايلي", color: "text-amber-600" },
        ...(dept ? [] : [{ k: "teacher" as Tab, label: "مع المدرسين (محسوبة محلولة)", color: "text-indigo-600" }]),
        { k: "closed", label: "مقفولة", color: "text-emerald-600" },
    ]

    const load = useCallback(async () => {
        try {
            const res = await fetch("/api/admin/tickets", { cache: "no-store" })
            const data = await res.json()
            if (!res.ok) throw new Error(data.error)
            setRows(data.tickets)
            setMe(data.me?.uid || null)
            setIsAdmin(!!data.isAdmin)
            setDept(data.dept || null)
            setTeam(data.team || [])
            setTeachers(data.instructors || [])
        } catch (e: any) {
            toast.error(e.message || "مقدرناش نحمّل التذاكر")
        } finally {
            setLoading(false)
        }
    }, [])
    useEffect(() => {
        load()
        const i = setInterval(load, 20_000)
        return () => clearInterval(i)
    }, [load])

    const inTab = useCallback(
        (r: Row, k: Tab) =>
            k === "open"
                ? r.status === "open" && (!!dept || !r.dept)
                : k === "closed"
                  ? r.status === "closed"
                  : k === "teacher"
                    ? r.owner === "instructor" && r.status !== "closed"
                    : k === "mine"
                      ? r.status === "in_progress" && r.owner !== "instructor" && r.assignee_id === me
                      : // with someone else, or waiting in a department
                        (r.status === "in_progress" && r.owner !== "instructor" && (isAdmin || r.assignee_id !== me)) || (r.status === "open" && !!r.dept && !dept),
        [me, isAdmin, dept],
    )
    const scoped = rows.filter((r) => (member === "all" || r.credit?.uid === member || (r.owner !== "instructor" && r.assignee_id === member)) && ofWho(r))
    const counts = useMemo(() => Object.fromEntries((["open", "mine", "in_progress", "teacher", "closed"] as Tab[]).map((k) => [k, scoped.filter((r) => inTab(r, k)).length])) as Record<Tab, number>, [scoped, inTab])
    const shown = scoped
        .filter(
            (r) =>
                inTab(r, tab) &&
                (cat === "all" || r.category === cat) &&
                (age === "all" || tab === "closed" || ageOf(r).k === age) &&
                (!q || `${r.number} ${r.name} ${r.phone} ${r.subject}`.includes(q.trim())),
        )
        // open work: oldest first so the longest-waiting customers get handled first; closed: newest first
        .sort((a, b) => (tab === "closed" ? (b.closed_at || 0) - (a.closed_at || 0) : Number(!!b.overdue) - Number(!!a.overdue) || a.created_at - b.created_at))
    const overdueCount = rows.filter((r) => r.overdue).length
    const unassignedAges = AGES.map((a) => ({ ...a, n: rows.filter((r) => inTab(r, "open") && ofWho(r) && ageOf(r).k === a.k).length }))
    const whoCount = (k: "student" | "instructor") => rows.filter((r) => r.status !== "closed" && (k === "instructor" ? r.user_role === "instructor" : r.user_role !== "instructor")).length

    return (
        <div className="space-y-6 font-arabic" dir="rtl">
            <div>
                <h1 className="text-3xl font-black">تذاكر الدعم</h1>
                <p className="text-muted-foreground text-sm">{dept ? `التذاكر اللي الدعم حوّلها لقسم ${deptLabel(dept)}. استلمها وكلّم العميل، أو رجّعها للدعم.` : "اللي الآلي محلّهوش. استلم التذكرة وكلّم العميل في نفس الشات لحد ما تقفلها."}</p>
            </div>

            {isAdmin && team.length > 0 && (
                <div className="rounded-2xl border-2 bg-card overflow-x-auto">
                    <table className="w-full text-sm text-right">
                        <thead className="bg-muted/40 text-xs text-muted-foreground">
                            <tr>
                                <th className="p-3">فريق الدعم</th>
                                <th className="p-3 text-center">معاه دلوقتي</th>
                                <th className="p-3 text-center">حل النهارده</th>
                                <th className="p-3 text-center">امبارح</th>
                                <th className="p-3 text-center">أول امبارح</th>
                                <th className="p-3 text-center">منها عند مدرسين</th>
                                <th className="p-3 text-center">إجمالي المحلول</th>
                            </tr>
                        </thead>
                        <tbody>
                            {team.map((m) => (
                                <tr
                                    key={m.uid}
                                    onClick={() => {
                                        setMember(member === m.uid ? "all" : m.uid)
                                        setTab(m.active ? "in_progress" : "closed")
                                    }}
                                    className={`border-t cursor-pointer hover:bg-muted/30 ${member === m.uid ? "bg-primary/10" : ""}`}
                                >
                                    <td className="p-3 font-bold">
                                        {m.name} {m.role === "admin" && <span className="text-[10px] text-muted-foreground">(أدمن)</span>}
                                    </td>
                                    <td className="p-3 text-center font-black text-amber-600">{m.active}</td>
                                    <td className="p-3 text-center font-black text-emerald-600">{m.today}</td>
                                    <td className="p-3 text-center">{m.yesterday}</td>
                                    <td className="p-3 text-center">{m.before}</td>
                                    <td className="p-3 text-center text-indigo-600">{m.transferred}</td>
                                    <td className="p-3 text-center">{m.total}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {member !== "all" && (
                        <div className="border-t p-2 text-xs flex items-center justify-between">
                            <span className="font-bold">بتعرض تذاكر {team.find((m) => m.uid === member)?.name} بس</span>
                            <button onClick={() => setMember("all")} className="font-bold text-primary">
                                اعرض الكل
                            </button>
                        </div>
                    )}
                </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-muted-foreground">نوع التذكرة:</span>
                {(
                    [
                        { k: "all", label: "الكل", tone: "bg-primary text-primary-foreground" },
                        { k: "student", label: `🎓 طلاب (${whoCount("student")} مفتوحة)`, tone: "bg-sky-600 text-white" },
                        { k: "instructor", label: `🧑‍🏫 مدرسين (${whoCount("instructor")} مفتوحة)`, tone: "bg-indigo-600 text-white" },
                    ] as const
                ).map((o) => (
                    <button
                        key={o.k}
                        onClick={() => {
                            setWho(o.k)
                            setCat("all")
                        }}
                        className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${who === o.k ? o.tone : "bg-muted hover:bg-muted/70"}`}
                    >
                        {o.label}
                    </button>
                ))}
            </div>

            {isAdmin && (
                <div className="rounded-2xl border-2 bg-card p-3 space-y-2">
                    <div className="text-xs font-bold text-muted-foreground">
                        التذاكر اللي محدش استلمها{who === "instructor" ? " (من المدرسين)" : who === "student" ? " (من الطلاب)" : ""}، بقالها قد إيه مستنية
                    </div>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                        {unassignedAges.map((a) => (
                            <button
                                key={a.k}
                                onClick={() => {
                                    setTab("open")
                                    setMember("all")
                                    setAge(age === a.k ? "all" : a.k)
                                }}
                                className={`rounded-xl px-4 py-3 text-right transition hover:brightness-110 ${a.tile} ${age === a.k ? "ring-2 ring-current" : ""}`}
                            >
                                <div className="text-[11px] font-bold opacity-90">{a.label}</div>
                                <div className="text-3xl font-black">{a.n}</div>
                            </button>
                        ))}
                    </div>
                </div>
            )}

            {isAdmin && teachers.length > 0 && (
                <div className="rounded-2xl border-2 bg-card overflow-x-auto">
                    <table className="w-full text-sm text-right">
                        <thead className="bg-muted/40 text-xs text-muted-foreground">
                            <tr>
                                <th className="p-3">المدرسين</th>
                                <th className="p-3 text-center">طلبات مفتوحة</th>
                                <th className="p-3 text-center">عدّت 24 ساعة من غير رد</th>
                                <th className="p-3 text-center">متوسط أول رد</th>
                                <th className="p-3 text-center">قفلها</th>
                                <th className="p-3 text-center">رجّعها للمنصة</th>
                            </tr>
                        </thead>
                        <tbody>
                            {teachers.map((s) => (
                                <tr key={s.uid} className="border-t">
                                    <td className="p-3 font-bold">مستر {s.name}</td>
                                    <td className="p-3 text-center font-black text-indigo-600">{s.open}</td>
                                    <td className={`p-3 text-center font-black ${s.overdue ? "text-rose-600" : ""}`}>{s.overdue}</td>
                                    <td className="p-3 text-center">{s.avg_reply_min == null ? "—" : s.avg_reply_min < 60 ? `${s.avg_reply_min} دقيقة` : `${Math.round(s.avg_reply_min / 60)} ساعة`}</td>
                                    <td className="p-3 text-center">{s.closed}</td>
                                    <td className="p-3 text-center">{s.returned}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            {overdueCount > 0 && (
                <button onClick={() => setTab("teacher")} className="w-full rounded-2xl bg-rose-500/15 text-rose-700 dark:text-rose-300 p-3 text-sm font-bold text-right">
                    ⏰ {overdueCount} طلب عند المدرسين عدّى 24 ساعة من غير رد. افتحه ورجّعه للمنصة وكمّل مع الطالب.
                </button>
            )}

            <div className={`grid gap-3 grid-cols-2 ${isAdmin ? "md:grid-cols-4" : "md:grid-cols-5"}`}>
                {TABS.map((t) => (
                    <button key={t.k} onClick={() => setTab(t.k)} className={`rounded-2xl border-2 p-4 text-right transition ${tab === t.k ? "border-primary bg-primary/5 shadow" : "border-transparent bg-muted/40 hover:bg-muted"}`}>
                        <div className="text-xs font-bold text-muted-foreground">{t.label}</div>
                        <div className={`text-3xl font-black ${t.color}`}>{counts[t.k]}</div>
                    </button>
                ))}
            </div>

            <div className="flex flex-wrap gap-2">
                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="دوّر برقم التذكرة أو الاسم أو الموبايل" className="max-w-xs" />
                <select value={cat} onChange={(e) => setCat(e.target.value)} className="border rounded-md px-3 text-sm bg-background">
                    <option value="all">كل التصنيفات</option>
                    {who !== "instructor" && (
                        <optgroup label="مشاكل الطلاب">
                            {STUDENT_TICKET_CATEGORIES.map((c) => (
                                <option key={c.id} value={c.id}>
                                    {c.icon} {c.label}
                                </option>
                            ))}
                        </optgroup>
                    )}
                    {who !== "student" && (
                        <optgroup label="مشاكل المدرسين">
                            {INSTRUCTOR_TICKET_CATEGORIES.map((c) => (
                                <option key={c.id} value={c.id}>
                                    {c.icon} {c.label}
                                </option>
                            ))}
                        </optgroup>
                    )}
                </select>
            </div>

            {loading ? (
                <div className="flex justify-center p-16">
                    <Loader2 className="h-8 w-8 animate-spin text-primary" />
                </div>
            ) : shown.length === 0 ? (
                <div className="text-center text-muted-foreground p-16 border-2 border-dashed rounded-2xl">مفيش تذاكر هنا</div>
            ) : (
                <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {shown.map((r) => {
                        const waiting = r.status !== "closed" && (r.last_customer_at || 0) > (r.last_agent_at || 0)
                        const a = r.status === "closed" || r.owner === "instructor" ? null : ageOf(r)
                        return (
                            <Link key={r.id} href={`/admin/tickets/${r.id}`} className={`rounded-2xl border bg-card p-4 space-y-2.5 hover:shadow-lg hover:border-primary/50 transition block ${a ? `border-s-4 ${a.strip}` : r.overdue ? "border-s-4 border-s-rose-500 bg-rose-500/5" : r.owner === "instructor" && r.status !== "closed" ? "border-s-4 border-s-indigo-400" : ""}`}>
                                {r.owner === "instructor" && r.status !== "closed" && (
                                    <div className={`inline-block text-[11px] font-bold rounded-full px-2.5 py-0.5 ${r.overdue ? "bg-rose-500/20 text-rose-700 dark:text-rose-300" : "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300"}`}>
                                        {r.overdue ? `⏰ مستر ${r.instructor_name} ما ردش` : `🎓 مع مستر ${r.instructor_name}${r.instructor_first_reply_at ? " • رد" : ""}`}
                                    </div>
                                )}
                                {a && <div className={`inline-block text-[11px] font-bold rounded-full px-2.5 py-0.5 ${a.badge}`}>⏱ بقالها {waited(r.created_at)}</div>}
                                <div className="flex items-center justify-between gap-2">
                                    <span className="font-black text-lg">#{r.number}</span>
                                    {waiting && (
                                        <span className="text-[11px] font-bold text-red-600 flex items-center gap-1">
                                            <MessageCircleWarning className="h-3.5 w-3.5" /> العميل مستني رد
                                        </span>
                                    )}
                                    {r.status === "closed" && (
                                        <span className={`text-[11px] font-bold rounded-full px-2 py-0.5 ${r.outcome === "unsolved" ? "bg-zinc-200 text-zinc-700" : "bg-emerald-100 text-emerald-800"}`}>
                                            {r.outcome === "unsolved" ? "متحلتش" : "اتحلت"}
                                        </span>
                                    )}
                                </div>
                                <div className="text-xs font-bold text-muted-foreground flex items-center gap-1.5">
                                    {r.user_role === "instructor" && <span className="rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 px-2 py-0.5 text-[10px] font-black">🧑‍🏫 مدرس</span>}
                                    {r.user_role === "guest" && <span className="rounded-full bg-zinc-500/15 px-2 py-0.5 text-[10px] font-black text-zinc-700 dark:text-zinc-300">زائر</span>}
                                    {r.dept && !dept && <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-black text-sky-700 dark:text-sky-300">{deptLabel(r.dept)}</span>}
                                    {r.account_stopped && <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-black text-rose-700 dark:text-rose-300">حساب محظور</span>}
                                    {categoryLabel(r.category)}
                                </div>
                                <p className="text-sm line-clamp-2 min-h-[2.5rem]">{r.subject || "—"}</p>
                                <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                                    <span className="flex items-center gap-1"><User className="h-3 w-3" />{r.name}</span>
                                    <span className="flex items-center gap-1" dir="ltr"><Phone className="h-3 w-3" />{r.phone}</span>
                                    <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{ago(r.created_at)}</span>
                                </div>
                                {r.status !== "open" && (
                                    <div className="text-xs border-t pt-2 font-bold text-muted-foreground">
                                        {r.status === "closed" ? `قفلها ${r.closed_by_name}` : r.owner === "instructor" ? `${r.course_title || ""} • حوّلها ${r.transferred_by_name || ""}` : `مع ${r.assignee_name}`}
                                    </div>
                                )}
                            </Link>
                        )
                    })}
                </div>
            )}
        </div>
    )
}
