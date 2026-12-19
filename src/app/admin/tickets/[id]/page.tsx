"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { useParams } from "next/navigation"
import Link from "next/link"
import { ArrowRight, Loader2, Send, Hand, CheckCircle2, XCircle, Bot, User, Headset, StickyNote, Phone } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"
import { categoryLabel } from "@/lib/ticket-categories"

type Msg = { role: "user" | "assistant" | "agent" | "system"; text: string; at: number; by_name?: string }
type Ev = { id: string; type: string; text?: string; by_name?: string; at: number; meta?: any }

const fmt = (ms?: number | null) => (ms ? new Date(ms).toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" }) : "—")
const time = (ms: number) => new Date(ms).toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" })
const dur = (a: number, b: number) => {
    const m = Math.round((b - a) / 60000)
    return m < 60 ? `${m} دقيقة` : m < 2880 ? `${Math.round(m / 60)} ساعة` : `${Math.round(m / 1440)} يوم`
}
const EV_LABEL: Record<string, string> = { created: "اتفتحت", assigned: "اتستلمت", note: "ملاحظة داخلية", closed: "اتقفلت", notified: "العميل شاف القفل" }

export default function TicketPage() {
    const { id } = useParams<{ id: string }>()
    const [data, setData] = useState<{ ticket: any; messages: Msg[]; events: Ev[]; me: string; isAdmin: boolean; team?: { uid: string; name: string }[] } | null>(null)
    const [denied, setDenied] = useState<string | null>(null)
    const [busy, setBusy] = useState(false)
    const [text, setText] = useState("")
    const [noteMode, setNoteMode] = useState(false)
    const [closeOpen, setCloseOpen] = useState(false)
    const [outcome, setOutcome] = useState<"solved" | "unsolved">("solved")
    const [resolution, setResolution] = useState("")
    const [publicText, setPublicText] = useState("")
    const endRef = useRef<HTMLDivElement>(null)
    const count = useRef(0)

    const load = useCallback(async () => {
        const res = await fetch(`/api/admin/tickets/${id}`, { cache: "no-store" })
        const d = await res.json().catch(() => ({}))
        if (res.ok) setData(d)
        else setDenied(d.error || "مش متاحة")
    }, [id])

    useEffect(() => {
        load()
        const i = setInterval(() => !denied && load(), 5000)
        return () => clearInterval(i)
    }, [load, denied])

    // scroll down only when something new arrives
    const items = data ? data.messages.length + data.events.filter((e) => e.type === "note").length : 0
    useEffect(() => {
        if (items !== count.current) {
            count.current = items
            endRef.current?.scrollIntoView({ behavior: "smooth" })
        }
    }, [items])

    const act = async (action: string, extra: Record<string, any> = {}) => {
        setBusy(true)
        try {
            const res = await fetch(`/api/admin/tickets/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, ...extra }) })
            const d = await res.json().catch(() => ({}))
            if (!res.ok) throw new Error(d.error || "فشل")
            await load()
            return true
        } catch (e: any) {
            toast.error(e.message)
            return false
        } finally {
            setBusy(false)
        }
    }

    if (denied && !data) {
        return (
            <div className="font-arabic text-center p-16 space-y-3" dir="rtl">
                <p className="font-bold">{denied}</p>
                <Link href="/admin/tickets" className="text-primary font-bold">
                    رجوع للتذاكر
                </Link>
            </div>
        )
    }
    if (!data) {
        return (
            <div className="flex justify-center p-24">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
        )
    }

    const t = data.ticket
    const mine = t.assignee_id === data.me
    const closed = t.status === "closed"
    const notes = data.events.filter((e) => e.type === "note")
    // one timeline: customer chat + internal notes (notes only visible here)
    const timeline: ({ kind: "msg" } & Msg | { kind: "note" } & Ev)[] = [
        ...data.messages.map((m) => ({ kind: "msg" as const, ...m })),
        ...notes.map((n) => ({ kind: "note" as const, ...n })),
    ].sort((a, b) => a.at - b.at)

    const send = async () => {
        const v = text.trim()
        if (!v) return
        if (await act(noteMode ? "note" : "message", { text: v })) setText("")
    }

    return (
        <div className="font-arabic space-y-4" dir="rtl">
            <Link href="/admin/tickets" className="inline-flex items-center gap-1 text-sm font-bold text-muted-foreground hover:text-foreground">
                <ArrowRight className="h-4 w-4" /> كل التذاكر
            </Link>

            <div className="grid lg:grid-cols-[1fr_300px] gap-4 items-start">
                {/* Chat */}
                <div className="rounded-2xl border-2 bg-card flex flex-col h-[calc(100vh-220px)] min-h-[480px] overflow-hidden">
                    <div className="flex items-center justify-between gap-3 border-b p-3 flex-wrap">
                        <div>
                            <div className="font-black text-xl">
                                تذكرة #{t.number} <span className="text-sm font-bold text-muted-foreground">• {categoryLabel(t.category)}</span>
                            </div>
                            <div className="text-xs text-muted-foreground">
                                {closed
                                    ? `${t.outcome === "unsolved" ? "اتقفلت من غير حل" : "اتحلت"} بواسطة ${t.closed_by_name} • ${fmt(t.closed_at)}`
                                    : t.assignee_name
                                      ? mine
                                          ? "معاك إنت. لازم تقفلها بنفسك."
                                          : `مع ${t.assignee_name}`
                                      : "محدش استلمها لسه"}
                            </div>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                            {!closed && data.isAdmin && (
                                <select
                                    value=""
                                    disabled={busy}
                                    onChange={(e) => {
                                        const m = data.team?.find((x) => x.uid === e.target.value)
                                        if (m && confirm(`تحوّل تذكرة #${t.number} لـ ${m.name}؟`)) act("assign", { to: m.uid })
                                    }}
                                    className="border rounded-md h-10 px-2 text-sm bg-background font-bold"
                                >
                                    <option value="">{t.assignee_id ? "انقلها لحد تاني…" : "حوّلها لحد من الفريق…"}</option>
                                    {data.team
                                        ?.filter((m) => m.uid !== t.assignee_id)
                                        .map((m) => (
                                            <option key={m.uid} value={m.uid}>
                                                {m.uid === data.me ? `أنا (${m.name})` : m.name}
                                            </option>
                                        ))}
                                </select>
                            )}
                            {!closed && !t.assignee_id && !data.isAdmin && (
                                <Button onClick={() => act("take")} disabled={busy} className="gap-2">
                                    <Hand className="h-4 w-4" /> استلم التذكرة
                                </Button>
                            )}
                            {!closed && mine && (
                                <Button onClick={() => setCloseOpen(true)} disabled={busy} className="gap-2 bg-emerald-600 hover:bg-emerald-700">
                                    <CheckCircle2 className="h-4 w-4" /> اقفل التذكرة
                                </Button>
                            )}
                        </div>
                    </div>

                    <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-muted/10">
                        {timeline.map((m, i) =>
                            m.kind === "note" ? (
                                <div key={`n${i}`} className="mx-auto max-w-[85%] rounded-xl border border-dashed border-violet-300 bg-violet-50 dark:bg-violet-950/30 px-3 py-2 text-sm">
                                    <div className="text-[10px] font-black text-violet-700 dark:text-violet-300 flex items-center gap-1">
                                        <StickyNote className="h-3 w-3" /> ملاحظة داخلية • {m.by_name} • {time(m.at)} (العميل مش شايفها)
                                    </div>
                                    <div className="whitespace-pre-wrap">{m.text}</div>
                                </div>
                            ) : m.role === "system" ? (
                                <div key={`m${i}`} className="text-center">
                                    <span className="inline-block max-w-[90%] whitespace-pre-wrap text-[11px] font-bold rounded-xl px-3 py-1.5 bg-amber-50 text-amber-900 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-900">
                                        {m.text}
                                    </span>
                                </div>
                            ) : (
                                <div key={`m${i}`} className={`flex gap-2 ${m.role === "user" ? "" : "flex-row-reverse"}`}>
                                    <div className={`h-8 w-8 rounded-full flex items-center justify-center shrink-0 text-white ${m.role === "user" ? "bg-primary" : m.role === "agent" ? "bg-sky-600" : "bg-emerald-600"}`}>
                                        {m.role === "user" ? <User className="h-4 w-4" /> : m.role === "agent" ? <Headset className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
                                    </div>
                                    <div
                                        className={`max-w-[75%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap break-words ${
                                            m.role === "user" ? "bg-card border" : m.role === "agent" ? "bg-sky-600 text-white" : "bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900"
                                        }`}
                                    >
                                        <div className={`text-[10px] font-bold mb-0.5 ${m.role === "agent" ? "text-white/80" : "text-muted-foreground"}`}>
                                            {m.role === "user" ? t.name : m.role === "agent" ? m.by_name : "الآلي"} • {time(m.at)}
                                        </div>
                                        {m.text}
                                    </div>
                                </div>
                            ),
                        )}
                        <div ref={endRef} />
                    </div>

                    {!closed && mine ? (
                        <div className="border-t p-3 space-y-2">
                            <div className="flex gap-2">
                                <button onClick={() => setNoteMode(false)} className={`text-xs font-bold rounded-full px-3 py-1 ${!noteMode ? "bg-sky-600 text-white" : "bg-muted"}`}>
                                    رسالة للعميل
                                </button>
                                <button onClick={() => setNoteMode(true)} className={`text-xs font-bold rounded-full px-3 py-1 ${noteMode ? "bg-violet-600 text-white" : "bg-muted"}`}>
                                    ملاحظة داخلية
                                </button>
                            </div>
                            <div className="flex gap-2 items-end">
                                <Textarea
                                    value={text}
                                    onChange={(e) => setText(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === "Enter" && !e.shiftKey) {
                                            e.preventDefault()
                                            send()
                                        }
                                    }}
                                    placeholder={noteMode ? "ملاحظة للفريق بس (العميل مش هيشوفها)" : "اكتب ردك للعميل..."}
                                    className={`min-h-[44px] max-h-32 resize-none ${noteMode ? "border-violet-400" : ""}`}
                                />
                                <Button onClick={send} disabled={busy || !text.trim()} size="icon" className="h-11 w-11 shrink-0">
                                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                                </Button>
                            </div>
                        </div>
                    ) : (
                        <div className="border-t p-3 text-center text-xs font-bold text-muted-foreground">
                            {closed ? "التذكرة مقفولة والمحادثة خلصت" : t.assignee_id ? `${t.assignee_name} بس اللي يقدر يرد ويقفل التذكرة دي` : "استلم التذكرة علشان تقدر ترد على العميل"}
                        </div>
                    )}
                </div>

                {/* Customer + history */}
                <div className="space-y-3">
                    <div className="rounded-2xl border-2 bg-card p-4 space-y-3 text-sm">
                        <div>
                            <div className="text-[11px] text-muted-foreground font-bold">العميل</div>
                            <div className="font-black">{t.name}</div>
                            <div className="text-xs text-muted-foreground">{t.user_role === "guest" ? "زائر (مش مسجل)" : "عنده حساب على المنصة"}</div>
                        </div>
                        <a href={`https://wa.me/2${t.phone}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 font-bold text-emerald-700" dir="ltr">
                            <Phone className="h-4 w-4" /> {t.phone}
                        </a>
                        <div className="text-xs text-muted-foreground border-t pt-2">
                            {t.reason === "user" ? "العميل طلب التحويل" : "الآلي حوّلها"} • {fmt(t.created_at)}
                        </div>
                        {closed && (
                            <div className="border-t pt-2 space-y-1">
                                <div className="text-[11px] text-muted-foreground font-bold">اللي حصل (بعد {dur(t.created_at, t.closed_at)})</div>
                                <div className="whitespace-pre-wrap">{t.resolution}</div>
                            </div>
                        )}
                    </div>

                    <div className="rounded-2xl border-2 bg-card p-4">
                        <div className="text-[11px] text-muted-foreground font-bold mb-2">السجل</div>
                        <ol className="space-y-2">
                            {data.events
                                .filter((e) => e.type !== "note")
                                .map((e) => (
                                    <li key={e.id} className="text-xs">
                                        <b>{EV_LABEL[e.type] || e.type}</b>
                                        {e.by_name ? ` • ${e.by_name}` : ""}
                                        <div className="text-muted-foreground">{fmt(e.at)}</div>
                                    </li>
                                ))}
                        </ol>
                    </div>
                </div>
            </div>

            <Dialog open={closeOpen} onOpenChange={setCloseOpen}>
                <DialogContent className="font-arabic" dir="rtl">
                    <DialogHeader>
                        <DialogTitle>قفل تذكرة #{t.number}</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-3">
                        <div className="grid grid-cols-2 gap-2">
                            <button onClick={() => setOutcome("solved")} className={`rounded-xl border-2 p-3 font-bold text-sm flex items-center justify-center gap-2 ${outcome === "solved" ? "border-emerald-500 bg-emerald-50 text-emerald-800" : ""}`}>
                                <CheckCircle2 className="h-4 w-4" /> اتحلت
                            </button>
                            <button onClick={() => setOutcome("unsolved")} className={`rounded-xl border-2 p-3 font-bold text-sm flex items-center justify-center gap-2 ${outcome === "unsolved" ? "border-zinc-500 bg-zinc-100 text-zinc-800" : ""}`}>
                                <XCircle className="h-4 w-4" /> متحلتش
                            </button>
                        </div>
                        <Textarea value={resolution} onChange={(e) => setResolution(e.target.value)} placeholder="إيه اللي حصل؟ (للسجل، العميل مش هيشوفه)" />
                        <Input value={publicText} onChange={(e) => setPublicText(e.target.value)} maxLength={300} placeholder="رسالة قصيرة للعميل (اختياري) مثلاً: الرصيد اتضاف لمحفظتك" />
                        <p className="text-[11px] text-muted-foreground">العميل هيشوف إن الشكوى اتقفلت والمحادثة خلصت، ولو محتاج حاجة تانية هيبدأ محادثة جديدة. وقت القفل بيتسجل لوحده.</p>
                    </div>
                    <DialogFooter className="gap-2">
                        <Button variant="outline" onClick={() => setCloseOpen(false)}>
                            رجوع
                        </Button>
                        <Button
                            disabled={busy || resolution.trim().length < 5}
                            onClick={async () => {
                                if (await act("close", { outcome, text: resolution, publicText })) setCloseOpen(false)
                            }}
                            className="bg-emerald-600 hover:bg-emerald-700"
                        >
                            اقفل التذكرة
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    )
}
