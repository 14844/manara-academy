"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { Loader2, RefreshCw, Phone, User, Clock, CheckCircle2, Hand, MessageSquare, Bot, StickyNote, RotateCcw, Bell, PlusCircle } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Textarea } from "@/components/ui/textarea"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet"
import { TICKET_CATEGORIES, TICKET_STATUS_LABEL, categoryLabel, type TicketStatus } from "@/lib/ticket-categories"

type Row = {
    id: string
    number: number
    status: TicketStatus
    category: string
    name: string
    phone: string
    subject: string
    reason: string
    user_role: string
    assignee_id: string | null
    assignee_name: string | null
    created_at: number
    updated_at: number
    assigned_at: number | null
    closed_at: number | null
    closed_by_name: string | null
    user_notified: boolean
}

const fmt = (ms?: number | null) => (ms ? new Date(ms).toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" }) : "—")
const ago = (ms: number) => {
    const m = Math.round((Date.now() - ms) / 60000)
    if (m < 60) return `من ${m} دقيقة`
    const h = Math.round(m / 60)
    if (h < 48) return `من ${h} ساعة`
    return `من ${Math.round(h / 24)} يوم`
}
const dur = (a: number, b: number) => {
    const m = Math.round((b - a) / 60000)
    return m < 60 ? `${m} دقيقة` : m < 2880 ? `${Math.round(m / 60)} ساعة` : `${Math.round(m / 1440)} يوم`
}

const STATUS_STYLE: Record<TicketStatus, string> = {
    open: "bg-red-100 text-red-800 border-red-300",
    in_progress: "bg-amber-100 text-amber-800 border-amber-300",
    closed: "bg-emerald-100 text-emerald-800 border-emerald-300",
}

export default function TicketsPage() {
    const [rows, setRows] = useState<Row[]>([])
    const [me, setMe] = useState<{ uid: string; name: string } | null>(null)
    const [loading, setLoading] = useState(true)
    const [tab, setTab] = useState<TicketStatus | "mine">("open")
    const [cat, setCat] = useState("all")
    const [q, setQ] = useState("")
    const [openId, setOpenId] = useState<string | null>(null)

    const load = useCallback(async () => {
        setLoading(true)
        try {
            const res = await fetch("/api/admin/tickets", { cache: "no-store" })
            const data = await res.json()
            if (!res.ok) throw new Error(data.error)
            setRows(data.tickets)
            setMe(data.me)
        } catch (e: any) {
            toast.error(e.message || "مقدرناش نحمّل التذاكر")
        } finally {
            setLoading(false)
        }
    }, [])
    useEffect(() => {
        load()
        const i = setInterval(load, 60_000)
        return () => clearInterval(i)
    }, [load])

    const counts = useMemo(
        () => ({
            open: rows.filter((r) => r.status === "open").length,
            in_progress: rows.filter((r) => r.status === "in_progress").length,
            closed: rows.filter((r) => r.status === "closed").length,
            mine: rows.filter((r) => r.assignee_id === me?.uid && r.status !== "closed").length,
        }),
        [rows, me],
    )
    const shown = rows.filter((r) => {
        if (tab === "mine" ? !(r.assignee_id === me?.uid && r.status !== "closed") : r.status !== tab) return false
        if (cat !== "all" && r.category !== cat) return false
        if (q && !`${r.number} ${r.name} ${r.phone} ${r.subject}`.includes(q.trim())) return false
        return true
    })

    // who is working on what
    const workload = useMemo(() => {
        const m = new Map<string, number>()
        rows.filter((r) => r.status === "in_progress" && r.assignee_name).forEach((r) => m.set(r.assignee_name!, (m.get(r.assignee_name!) || 0) + 1))
        return [...m.entries()]
    }, [rows])

    return (
        <div className="space-y-6 font-arabic" dir="rtl">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h1 className="text-3xl font-black">تذاكر الدعم</h1>
                    <p className="text-muted-foreground text-sm">الشكاوى اللي الآلي محلّهاش وحوّلها لفريق دعم المنصة</p>
                </div>
                <Button variant="outline" onClick={load} disabled={loading} className="gap-2">
                    <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> تحديث
                </Button>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {([
                    ["open", "مفتوحة", "text-red-600"],
                    ["in_progress", "جاري العمل عليها", "text-amber-600"],
                    ["closed", "مقفولة", "text-emerald-600"],
                    ["mine", "معايا أنا", "text-primary"],
                ] as const).map(([k, label, color]) => (
                    <button key={k} onClick={() => setTab(k)} className={`rounded-2xl border-2 p-4 text-right transition ${tab === k ? "border-primary bg-primary/5 shadow" : "border-transparent bg-muted/40 hover:bg-muted"}`}>
                        <div className="text-xs font-bold text-muted-foreground">{label}</div>
                        <div className={`text-3xl font-black ${color}`}>{counts[k]}</div>
                    </button>
                ))}
            </div>

            {workload.length > 0 && (
                <div className="flex flex-wrap gap-2 text-xs">
                    <span className="font-bold text-muted-foreground">شغالين دلوقتي:</span>
                    {workload.map(([n, c]) => (
                        <Badge key={n} variant="outline" className="gap-1">
                            <User className="h-3 w-3" /> {n}: {c}
                        </Badge>
                    ))}
                </div>
            )}

            <div className="flex flex-wrap gap-2">
                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="دوّر برقم التذكرة أو الاسم أو الموبايل" className="max-w-xs" />
                <select value={cat} onChange={(e) => setCat(e.target.value)} className="border rounded-md px-3 text-sm bg-background">
                    <option value="all">كل التصنيفات</option>
                    {TICKET_CATEGORIES.map((c) => (
                        <option key={c.id} value={c.id}>
                            {c.icon} {c.label}
                        </option>
                    ))}
                </select>
            </div>

            {loading && rows.length === 0 ? (
                <div className="flex justify-center p-16">
                    <Loader2 className="h-8 w-8 animate-spin text-primary" />
                </div>
            ) : shown.length === 0 ? (
                <div className="text-center text-muted-foreground p-16 border-2 border-dashed rounded-2xl">مفيش تذاكر هنا</div>
            ) : (
                <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {shown.map((r) => (
                        <button key={r.id} onClick={() => setOpenId(r.id)} className="text-right rounded-2xl border-2 bg-card p-4 space-y-3 hover:border-primary hover:shadow-lg transition">
                            <div className="flex items-center justify-between gap-2">
                                <span className="font-black text-lg">#{r.number}</span>
                                <span className={`text-[11px] font-bold border rounded-full px-2 py-0.5 ${STATUS_STYLE[r.status]}`}>{TICKET_STATUS_LABEL[r.status]}</span>
                            </div>
                            <div className="text-xs font-bold text-muted-foreground">{categoryLabel(r.category)}</div>
                            <p className="text-sm line-clamp-2 min-h-[2.5rem]">{r.subject || "—"}</p>
                            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                                <span className="flex items-center gap-1"><User className="h-3 w-3" />{r.name}</span>
                                <span className="flex items-center gap-1" dir="ltr"><Phone className="h-3 w-3" />{r.phone}</span>
                                <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{ago(r.created_at)}</span>
                            </div>
                            <div className="text-xs border-t pt-2">
                                {r.status === "closed" ? (
                                    <span className="text-emerald-700 font-bold">
                                        قفلها {r.closed_by_name} • {fmt(r.closed_at)} {r.user_notified ? "• العميل اتبلّغ ✅" : "• لسه العميل متبلّغش"}
                                    </span>
                                ) : r.assignee_name ? (
                                    <span className="text-amber-700 font-bold">🛠️ {r.assignee_name} شغال عليها</span>
                                ) : (
                                    <span className="text-red-600 font-bold">محدش استلمها لسه</span>
                                )}
                            </div>
                        </button>
                    ))}
                </div>
            )}

            <TicketSheet id={openId} me={me} onClose={() => setOpenId(null)} onChanged={load} />
        </div>
    )
}

const EVENT_STYLE: Record<string, { icon: any; color: string; label: string }> = {
    created: { icon: PlusCircle, color: "text-red-600 bg-red-50", label: "اتفتحت التذكرة" },
    chat_user: { icon: User, color: "text-sky-700 bg-sky-50", label: "العميل" },
    chat_bot: { icon: Bot, color: "text-emerald-700 bg-emerald-50", label: "الآلي" },
    assigned: { icon: Hand, color: "text-amber-700 bg-amber-50", label: "استلام" },
    released: { icon: Hand, color: "text-zinc-600 bg-zinc-100", label: "ترك التذكرة" },
    note: { icon: StickyNote, color: "text-violet-700 bg-violet-50", label: "ملاحظة داخلية" },
    closed: { icon: CheckCircle2, color: "text-emerald-700 bg-emerald-50", label: "اتقفلت" },
    reopened: { icon: RotateCcw, color: "text-red-600 bg-red-50", label: "اتفتحت تاني" },
    notified: { icon: Bell, color: "text-sky-700 bg-sky-50", label: "تبليغ العميل" },
}

function TicketSheet({ id, me, onClose, onChanged }: { id: string | null; me: { uid: string; name: string } | null; onClose: () => void; onChanged: () => void }) {
    const [data, setData] = useState<{ ticket: any; events: any[] } | null>(null)
    const [busy, setBusy] = useState(false)
    const [note, setNote] = useState("")
    const [resolution, setResolution] = useState("")
    const [publicText, setPublicText] = useState("")

    const load = useCallback(async () => {
        if (!id) return
        const res = await fetch(`/api/admin/tickets/${id}`, { cache: "no-store" })
        const d = await res.json()
        if (res.ok) setData(d)
        else toast.error(d.error || "خطأ")
    }, [id])
    useEffect(() => {
        setData(null)
        setNote("")
        setResolution("")
        setPublicText("")
        load()
    }, [load])

    const act = async (action: string, extra: Record<string, any> = {}) => {
        setBusy(true)
        try {
            let res = await fetch(`/api/admin/tickets/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, ...extra }) })
            let d = await res.json().catch(() => ({}))
            if (res.status === 409 && d.taken && confirm(`${d.error}. تستلمها انت بداله؟`)) {
                res = await fetch(`/api/admin/tickets/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, force: true }) })
                d = await res.json().catch(() => ({}))
            }
            if (!res.ok) throw new Error(d.error || "فشل")
            toast.success("تم")
            setNote("")
            await load()
            onChanged()
        } catch (e: any) {
            if (e.message) toast.error(e.message)
        } finally {
            setBusy(false)
        }
    }

    const t = data?.ticket
    return (
        <Sheet open={!!id} onOpenChange={(o) => !o && onClose()}>
            <SheetContent side="left" className="w-full sm:max-w-2xl overflow-y-auto font-arabic" dir="rtl">
                {!t ? (
                    <div className="flex justify-center p-16">
                        <Loader2 className="h-8 w-8 animate-spin" />
                    </div>
                ) : (
                    <div className="space-y-5">
                        <SheetHeader className="text-right">
                            <SheetTitle className="flex items-center gap-3 text-2xl">
                                تذكرة #{t.number}
                                <span className={`text-xs font-bold border rounded-full px-2 py-0.5 ${STATUS_STYLE[t.status as TicketStatus]}`}>{TICKET_STATUS_LABEL[t.status as TicketStatus]}</span>
                            </SheetTitle>
                            <SheetDescription>{categoryLabel(t.category)}</SheetDescription>
                        </SheetHeader>

                        <div className="grid grid-cols-2 gap-2 text-sm">
                            <Info label="الاسم" value={t.name} />
                            <Info label="الموبايل" value={<a href={`https://wa.me/2${t.phone}`} target="_blank" rel="noopener noreferrer" className="text-emerald-700 font-bold" dir="ltr">{t.phone} (واتساب)</a>} />
                            <Info label="نوع الحساب" value={t.user_role === "guest" ? "زائر (مش مسجل)" : t.user_role} />
                            <Info label="اتحولت لأن" value={t.reason === "user" ? "العميل طلب" : "الآلي محلّهاش"} />
                            <Info label="اتفتحت" value={fmt(t.created_at)} />
                            <Info label="الماسكها" value={t.assignee_name ? `${t.assignee_name} (${fmt(t.assigned_at)})` : "محدش"} />
                            {t.status === "closed" && (
                                <>
                                    <Info label="قفلها" value={t.closed_by_name} />
                                    <Info label="اتقفلت" value={`${fmt(t.closed_at)} (بعد ${dur(t.created_at, t.closed_at)})`} />
                                    <Info label="الحل" value={t.resolution} wide />
                                    {t.resolution_public && <Info label="اللي اتقال للعميل" value={t.resolution_public} wide />}
                                    <Info label="تبليغ العميل" value={t.user_notified ? `اتبلّغ في الشات ${fmt(t.notified_at)}` : "لسه (هيتبلّغ أول ما يفتح الشات)"} wide />
                                </>
                            )}
                        </div>

                        {/* actions */}
                        <div className="rounded-2xl border-2 p-3 space-y-3 bg-muted/20">
                            {t.status !== "closed" ? (
                                <>
                                    <div className="flex flex-wrap gap-2">
                                        {t.assignee_id !== me?.uid ? (
                                            <Button onClick={() => act("take")} disabled={busy} className="gap-2">
                                                <Hand className="h-4 w-4" /> أنا هشتغل عليها
                                            </Button>
                                        ) : (
                                            <Button variant="outline" onClick={() => act("release")} disabled={busy}>
                                                سيبها لحد تاني
                                            </Button>
                                        )}
                                    </div>
                                    <div className="space-y-2">
                                        <div className="text-xs font-bold">قفل التذكرة (الوقت والتاريخ بيتسجلوا لوحدهم)</div>
                                        <Textarea value={resolution} onChange={(e) => setResolution(e.target.value)} placeholder="اتحلت إزاي؟ (للفريق والسجل)" />
                                        <Input value={publicText} onChange={(e) => setPublicText(e.target.value)} placeholder="رسالة قصيرة للعميل (اختياري) مثلاً: الكورس اتفعّل على حسابك" maxLength={300} />
                                        <Button onClick={() => act("close", { text: resolution, publicText })} disabled={busy || resolution.trim().length < 5} className="bg-emerald-600 hover:bg-emerald-700 gap-2">
                                            <CheckCircle2 className="h-4 w-4" /> اتحلت، اقفل التذكرة
                                        </Button>
                                    </div>
                                </>
                            ) : (
                                <Button variant="outline" onClick={() => act("reopen")} disabled={busy} className="gap-2">
                                    <RotateCcw className="h-4 w-4" /> افتحها تاني
                                </Button>
                            )}
                            <div className="flex gap-2">
                                <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="ملاحظة داخلية (مثلاً: كلمته ومردش)" />
                                <Button variant="secondary" onClick={() => act("note", { text: note })} disabled={busy || note.trim().length < 2}>
                                    أضف
                                </Button>
                            </div>
                        </div>

                        {/* chat before the ticket */}
                        <section className="space-y-2">
                            <h3 className="font-black flex items-center gap-2">
                                <MessageSquare className="h-4 w-4" /> المحادثة مع الآلي قبل التذكرة
                            </h3>
                            <div className="rounded-2xl border p-3 space-y-2 max-h-80 overflow-y-auto bg-muted/10">
                                {(t.transcript || []).length === 0 && <div className="text-xs text-muted-foreground">مفيش</div>}
                                {(t.transcript || []).map((m: any, i: number) => (
                                    <div key={i} className={`rounded-xl p-2 text-sm whitespace-pre-wrap ${m.role === "user" ? "bg-sky-50 border border-sky-200 mr-8" : "bg-white dark:bg-zinc-900 border ml-8"}`}>
                                        <div className="text-[10px] font-bold text-muted-foreground mb-0.5">
                                            {m.role === "user" ? t.name : "الآلي"} • {fmt(m.at)}
                                        </div>
                                        {m.text}
                                    </div>
                                ))}
                            </div>
                        </section>

                        {/* timeline */}
                        <section className="space-y-2">
                            <h3 className="font-black flex items-center gap-2">
                                <Clock className="h-4 w-4" /> كل اللي حصل من أول الشكوى لحد الحل
                            </h3>
                            <ol className="relative border-r-2 border-muted pr-4 space-y-3">
                                {data!.events.map((e) => {
                                    const st = EVENT_STYLE[e.type] || { icon: Clock, color: "text-zinc-600 bg-zinc-100", label: e.type }
                                    const Icon = st.icon
                                    return (
                                        <li key={e.id} className="relative">
                                            <span className={`absolute -right-[27px] top-1 h-5 w-5 rounded-full flex items-center justify-center ${st.color}`}>
                                                <Icon className="h-3 w-3" />
                                            </span>
                                            <div className="text-xs text-muted-foreground">
                                                <b className="text-foreground">{st.label}</b> {e.by_name ? `• ${e.by_name}` : ""} • {fmt(e.at)}
                                            </div>
                                            {e.text && <div className="text-sm whitespace-pre-wrap mt-0.5">{e.text}</div>}
                                            {e.meta?.public && <div className="text-xs text-emerald-700 mt-0.5">للعميل: {e.meta.public}</div>}
                                        </li>
                                    )
                                })}
                            </ol>
                        </section>
                    </div>
                )}
            </SheetContent>
        </Sheet>
    )
}

function Info({ label, value, wide }: { label: string; value: React.ReactNode; wide?: boolean }) {
    return (
        <div className={`rounded-xl bg-muted/40 p-2.5 ${wide ? "col-span-2" : ""}`}>
            <div className="text-[11px] text-muted-foreground font-bold">{label}</div>
            <div className="font-bold break-words">{value || "—"}</div>
        </div>
    )
}
