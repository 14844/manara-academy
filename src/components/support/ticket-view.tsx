"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { ArrowRight, Loader2, Send, Hand, CheckCircle2, XCircle, Bot, User, Headset, StickyNote, Phone, Forward, Undo2, RotateCcw, GraduationCap, AlarmClock, ImagePlus } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog"
import { MAX_CHAT_IMAGES, TICKET_DEPTS, categoryLabel, deptLabel, type TicketDept } from "@/lib/ticket-categories"

type Msg = { role: "user" | "assistant" | "agent" | "system"; text: string; at: number; by_name?: string; by_team?: string; by_member?: boolean; image?: string }
type Ev = { id: string; type: string; text?: string; by_name?: string; at: number; meta?: any }
type Exam = { course_id: string; lesson_id: string; course_title: string; title: string; score: number; attempt: number; needs_grading: boolean }
type Data = {
    ticket: any
    messages: Msg[]
    events: Ev[]
    me: string
    side: "platform" | "instructor"
    isAdmin: boolean
    isOwner?: boolean
    team?: { uid: string; name: string }[]
    student_courses: { course_id: string; title: string; status?: string }[]
    student_exams: Exam[]
    can_support?: boolean
    money?: {
        teacher: boolean
        balance: number | null
        requests: { id: string; amount: number; status: string; from: string; at: string }[]
        purchases: { course_id: string; title: string; amount: number; status: string; at: string }[]
    } | null
    account?: { stopped: boolean; block: { reason: string; by_name: string; at: number } | null } | null
}

const fmt = (ms?: number | null) => (ms ? new Date(ms).toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" }) : "—")
const time = (ms: number) => new Date(ms).toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" })
const dur = (a: number, b: number) => {
    const m = Math.max(0, Math.round((b - a) / 60000))
    return m < 60 ? `${m} دقيقة` : m < 2880 ? `${Math.round(m / 60)} ساعة` : `${Math.round(m / 1440)} يوم`
}
const EV_LABEL: Record<string, string> = {
    created: "اتفتحت",
    assigned: "اتستلمت",
    released: "رجعت للتيم",
    note: "ملاحظة داخلية",
    closed: "اتقفلت",
    notified: "العميل شاف القفل",
    transferred: "اتحولت للمدرس",
    returned: "المدرس رجّعها للمنصة",
    takeback: "المنصة استرجعتها",
    retake: "إعادة امتحان",
}
const MONEY_STATUS: Record<string, string> = { pending: "مستني مراجعة", approved: "اتقبل", paid: "اتحول", rejected: "اترفض" }
const day = (v: string) => (v && !Number.isNaN(Date.parse(v)) ? new Date(v).toLocaleDateString("ar-EG", { day: "numeric", month: "short" }) : "")
const RETAKE_REASONS = ["ظرف صحي", "النت فصل أثناء الامتحان", "مشكلة في الجهاز", "ظرف عائلي"]

function Row({ label, value, block, tone }: { label: string; value?: React.ReactNode; block?: boolean; tone?: string }) {
    return (
        <div className={`py-2 ${block ? "space-y-0.5" : "flex items-start justify-between gap-3"}`}>
            <dt className="text-xs text-muted-foreground shrink-0">{label}</dt>
            <dd className={`font-bold text-xs ${block ? "whitespace-pre-wrap" : "text-left"} ${tone || ""}`}>{value || "—"}</dd>
        </div>
    )
}

const closedOf = (t: any) => t.status === "closed"

export function TicketView({ id, side }: { id: string; side: "platform" | "instructor" }) {
    const api = side === "platform" ? `/api/admin/tickets/${id}` : `/api/instructor/requests/${id}`
    const back = side === "platform" ? { href: "/admin/tickets", label: "كل التذاكر" } : { href: "/instructor/requests", label: "كل الطلبات" }
    const [data, setData] = useState<Data | null>(null)
    const [denied, setDenied] = useState<string | null>(null)
    const [busy, setBusy] = useState(false)
    const [text, setText] = useState("")
    const [noteMode, setNoteMode] = useState(false)
    const [dialog, setDialog] = useState<null | "close" | "transfer" | "return" | "retake" | "dept">(null)
    const [outcome, setOutcome] = useState<"solved" | "unsolved">("solved")
    const [resolution, setResolution] = useState("")
    const [publicText, setPublicText] = useState("")
    const [pick, setPick] = useState("")
    const [reason, setReason] = useState("")
    const endRef = useRef<HTMLDivElement>(null)
    const fileRef = useRef<HTMLInputElement>(null)
    const [uploading, setUploading] = useState(false)
    const count = useRef(0)

    const load = useCallback(async () => {
        const res = await fetch(api, { cache: "no-store" })
        const d = await res.json().catch(() => ({}))
        if (res.ok) setData(d)
        else setDenied(d.error || "مش متاحة")
    }, [api])

    useEffect(() => {
        load()
        const i = setInterval(() => !denied && load(), 5000)
        return () => clearInterval(i)
    }, [load, denied])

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
            const res = await fetch(api, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, ...extra }) })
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
    const unblock = async () => {
        setBusy(true)
        try {
            const res = await fetch("/api/admin/users", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: data?.ticket.user_id, action: "update_status", status: "approved" }) })
            const d = await res.json().catch(() => ({}))
            if (!res.ok) throw new Error(d.error || "فشل")
            toast.success("الحساب اشتغل تاني")
            await load()
        } catch (e: any) {
            toast.error(e.message)
        } finally {
            setBusy(false)
        }
    }
    const openDialog = (k: typeof dialog) => {
        setPick("")
        setReason("")
        setDialog(k)
    }

    if (denied && !data) {
        return (
            <div className="font-arabic text-center p-16 space-y-3" dir="rtl">
                <p className="font-bold">{denied}</p>
                <Link href={back.href} className="text-primary font-bold">
                    رجوع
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
    const platform = side === "platform"
    const withTeacher = t.owner === "instructor"
    const isOwner = !platform && !!data.isOwner
    // teacher side: a free ticket, or the teacher taking over from a member
    const canTake = !closedOf(t) && !platform && withTeacher && t.assignee_id !== data.me && (!t.assignee_id || isOwner)
    const mine = t.assignee_id === data.me && (platform ? !withTeacher : withTeacher)
    const closed = t.status === "closed"
    const notes = data.events.filter((e) => e.type === "note")
    const notified = data.events.find((e) => e.type === "notified")
    const teacherReply = t.instructor_first_reply_at
    const timeline: (({ kind: "msg" } & Msg) | ({ kind: "note" } & Ev))[] = [
        ...data.messages.map((m) => ({ kind: "msg" as const, ...m })),
        ...notes.map((n) => ({ kind: "note" as const, ...n })),
    ].sort((a, b) => a.at - b.at)

    const send = async () => {
        const v = text.trim()
        if (!v) return
        if (await act(noteMode ? "note" : "message", { text: v })) setText("")
    }

    const canRetake = !closed && !!t.user_id && data.student_exams.length > 0 && (mine || (platform && data.isAdmin))
    const canAssign = !closed && (platform ? data.isAdmin && !withTeacher : isOwner && withTeacher && !!data.team)
    const canTransfer = platform && !closed && mine && !!t.user_id && data.student_courses.length > 0
    const canDept = platform && !closed && mine
    const canTakeBack = platform && !closed && withTeacher && (t.overdue || data.isAdmin)

    const status = closed
        ? `${t.outcome === "unsolved" ? "اتقفلت من غير حل" : "اتحلت"} بواسطة ${t.closed_by_name} • ${fmt(t.closed_at)}`
        : withTeacher
          ? platform
              ? `مع مستر ${t.instructor_name} (${t.course_title || ""})${t.assignee_id && t.assignee_id !== t.instructor_id ? ` — ماسكها ${t.assignee_name} من تيمه` : !t.assignee_id ? " — لسه محدش استلمها من تيمه" : ""}`
              : mine
                ? "الطلب ده معاك. رد على الطالب واقفله، أو رجّعه للمنصة لو مش تبعك."
                : t.assignee_id
                  ? `مع ${t.assignee_name}`
                  : "محدش من التيم استلمه لسه"
          : t.assignee_name
            ? mine
                ? "معاك إنت. لازم تقفلها بنفسك."
                : `مع ${t.assignee_name}`
            : t.dept
              ? `عند قسم ${deptLabel(t.dept)}، لسه محدش استلمها`
              : "محدش استلمها لسه"

    return (
        <div className="font-arabic space-y-4" dir="rtl">
            <Link href={back.href} className="inline-flex items-center gap-1 text-sm font-bold text-muted-foreground hover:text-foreground">
                <ArrowRight className="h-4 w-4" /> {back.label}
            </Link>

            {withTeacher && !closed && (
                <div className={`rounded-xl px-4 py-2.5 text-sm font-bold flex items-center gap-2 ${t.overdue ? "bg-rose-500/15 text-rose-700 dark:text-rose-300" : teacherReply ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "bg-amber-500/15 text-amber-700 dark:text-amber-300"}`}>
                    <AlarmClock className="h-4 w-4 shrink-0" />
                    {t.overdue
                        ? platform
                            ? `مستر ${t.instructor_name} ما ردش خلال 24 ساعة. تقدر ترجّعها وتكمل إنت.`
                            : "عدّت 24 ساعة من غير رد، والمنصة تقدر تسترجع الطلب. رد على الطالب دلوقتي."
                        : teacherReply
                          ? `${platform ? `مستر ${t.instructor_name}` : mine && isOwner ? "إنت" : "التيم"} رد بعد ${dur(t.transferred_at, teacherReply)} من التحويل`
                          : `باقي ${dur(Date.now(), t.instructor_due_at)} على مهلة الرد (24 ساعة)`}
                </div>
            )}

            <div className="grid lg:grid-cols-[1fr_300px] gap-4 items-start">
                <div className="rounded-2xl border bg-card flex flex-col h-[calc(100vh-240px)] min-h-[480px] overflow-hidden">
                    <div className="flex items-center justify-between gap-3 border-b p-3 flex-wrap">
                        <div>
                            <div className="font-black text-xl">
                                {platform ? "تذكرة" : "طلب"} #{t.number} <span className="text-sm font-bold text-muted-foreground">• {categoryLabel(t.category)}</span>
                            </div>
                            <div className="text-xs text-muted-foreground">{status}</div>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                            {canAssign && (
                                <select
                                    value=""
                                    disabled={busy}
                                    onChange={(e) => {
                                        const m = data.team?.find((x) => x.uid === e.target.value)
                                        if (m && confirm(`تحوّل ${platform ? "تذكرة" : "طلب"} #${t.number} لـ ${m.name}؟`)) act("assign", { to: m.uid })
                                    }}
                                    className="border rounded-md h-9 px-2 text-sm bg-background font-bold"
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
                            {((platform && !closed && !withTeacher && !t.assignee_id && !data.isAdmin) || canTake) && (
                                <Button size="sm" onClick={() => act("take")} disabled={busy} className="gap-1.5">
                                    <Hand className="h-4 w-4" /> {platform ? (t.dept && data.can_support ? "رجّعها ليا" : "استلم التذكرة") : "استلم الطلب"}
                                </Button>
                            )}
                            {canTakeBack && (
                                <Button size="sm" onClick={() => confirm("ترجّع التذكرة من المدرس وتكملها إنت؟") && act("takeback")} disabled={busy} className="gap-1.5 bg-rose-600 hover:bg-rose-700 text-white">
                                    <Undo2 className="h-4 w-4" /> رجّعها للمنصة
                                </Button>
                            )}
                            {canTransfer && (
                                <Button size="sm" onClick={() => openDialog("transfer")} disabled={busy} className="gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white">
                                    <Forward className="h-4 w-4" /> حوّل للمدرس
                                </Button>
                            )}
                            {canDept && (
                                <Button size="sm" variant="secondary" onClick={() => openDialog("dept")} disabled={busy} className="gap-1.5 font-bold">
                                    {data.can_support ? <Forward className="h-4 w-4" /> : <Undo2 className="h-4 w-4" />} {data.can_support ? "حوّل لقسم" : "رجّعها للدعم"}
                                </Button>
                            )}
                            {canRetake && (
                                <Button size="sm" onClick={() => openDialog("retake")} disabled={busy} className="gap-1.5 bg-violet-600 hover:bg-violet-700 text-white">
                                    <RotateCcw className="h-4 w-4" /> اسمح بإعادة امتحان
                                </Button>
                            )}
                            {!platform && mine && !closed && (
                                <Button size="sm" variant="outline" onClick={() => openDialog("return")} disabled={busy} className="gap-1.5">
                                    <Undo2 className="h-4 w-4" /> مش تبعي، رجّعه للمنصة
                                </Button>
                            )}
                            {!closed && mine && (
                                <Button size="sm" onClick={() => setDialog("close")} disabled={busy} className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white">
                                    <CheckCircle2 className="h-4 w-4" /> اقفل {platform ? "التذكرة" : "الطلب"}
                                </Button>
                            )}
                        </div>
                    </div>

                    <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-muted/10">
                        {timeline.map((m, i) =>
                            m.kind === "note" ? (
                                <div key={`n${i}`} className="mx-auto max-w-[85%] rounded-xl border border-dashed border-violet-400/50 bg-violet-500/10 px-3 py-2 text-sm">
                                    <div className="text-[10px] font-black text-violet-700 dark:text-violet-300 flex items-center gap-1">
                                        <StickyNote className="h-3 w-3" /> ملاحظة داخلية • {m.by_name} • {time(m.at)} (الطالب مش شايفها)
                                    </div>
                                    <div className="whitespace-pre-wrap">{m.text}</div>
                                </div>
                            ) : m.role === "system" ? (
                                <div key={`m${i}`} className="text-center">
                                    <span className="inline-block max-w-[90%] whitespace-pre-wrap text-[11px] font-bold rounded-xl px-3 py-1.5 bg-amber-500/15 text-amber-800 dark:text-amber-200">{m.text}</span>
                                </div>
                            ) : (
                                <div key={`m${i}`} className={`flex gap-2 ${m.role === "user" ? "" : "flex-row-reverse"}`}>
                                    <div
                                        className={`h-8 w-8 rounded-full flex items-center justify-center shrink-0 text-white ${
                                            m.role === "user" ? "bg-primary" : m.role === "agent" ? (m.by_team === "instructor" ? "bg-indigo-600" : "bg-sky-600") : "bg-emerald-600"
                                        }`}
                                    >
                                        {m.role === "user" ? <User className="h-4 w-4" /> : m.role === "agent" ? m.by_team === "instructor" ? <GraduationCap className="h-4 w-4" /> : <Headset className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
                                    </div>
                                    <div
                                        className={`max-w-[75%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap break-words ${
                                            m.role === "user" ? "bg-card border" : m.role === "agent" ? (m.by_team === "instructor" ? "bg-indigo-600 text-white" : "bg-sky-600 text-white") : "bg-emerald-500/10"
                                        }`}
                                    >
                                        <div className={`text-[10px] font-bold mb-0.5 ${m.role === "agent" ? "text-white/80" : "text-muted-foreground"}`}>
                                            {m.role === "user" ? t.name : m.role === "agent" ? (m.by_member ? m.by_name : m.by_team === "instructor" ? `مستر ${m.by_name}` : `${m.by_name} • دعم المنصة`) : "الآلي"} • {time(m.at)}
                                        </div>
                                        {m.image ? (
                                            <a href={`/api/support/image?path=${encodeURIComponent(m.image)}`} target="_blank" rel="noopener noreferrer">
                                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                                <img src={`/api/support/image?path=${encodeURIComponent(m.image)}`} alt="صورة" className="rounded-xl max-h-64 w-auto mt-1" loading="lazy" />
                                            </a>
                                        ) : (
                                            m.text
                                        )}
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
                                    رسالة للطالب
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
                                    placeholder={noteMode ? "ملاحظة داخلية (الطالب مش هيشوفها)" : "اكتب ردك للطالب..."}
                                    className={`min-h-[44px] max-h-32 resize-none ${noteMode ? "border-violet-400" : ""}`}
                                />
                                <input
                                    ref={fileRef}
                                    type="file"
                                    accept="image/png,image/jpeg,image/webp"
                                    className="hidden"
                                    onChange={async (e) => {
                                        const file = e.target.files?.[0]
                                        e.target.value = ""
                                        if (!file) return
                                        setUploading(true)
                                        try {
                                            const res = await fetch("/api/support/image", { method: "POST", headers: { "Content-Type": file.type, "x-ticket-id": id }, body: file })
                                            const d = await res.json().catch(() => ({}))
                                            if (!res.ok) throw new Error(d.error || "فشل رفع الصورة")
                                            await load()
                                        } catch (err: any) {
                                            toast.error(err.message)
                                        } finally {
                                            setUploading(false)
                                        }
                                    }}
                                />
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-11 w-11 shrink-0"
                                    disabled={uploading || noteMode || data.messages.filter((x) => x.image).length >= MAX_CHAT_IMAGES}
                                    onClick={() => fileRef.current?.click()}
                                    title={`ابعت صورة للعميل (الحد ${MAX_CHAT_IMAGES} صور في المحادثة)`}
                                >
                                    {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-5 w-5" />}
                                </Button>
                                <Button onClick={send} disabled={busy || !text.trim()} size="icon" className="h-11 w-11 shrink-0">
                                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                                </Button>
                            </div>
                        </div>
                    ) : (
                        <div className="border-t p-3 text-center text-xs font-bold text-muted-foreground">
                            {closed
                                ? "المحادثة خلصت"
                                : withTeacher && platform
                                  ? `مستر ${t.instructor_name} هو اللي بيرد دلوقتي. إنت متابع معاه.`
                                  : t.assignee_id
                                    ? `${t.assignee_name} بس اللي يقدر يرد ويقفل`
                                    : `استلم ${platform ? "التذكرة" : "الطلب"} علشان تقدر ترد`}
                        </div>
                    )}
                </div>

                <div className="space-y-3">
                    <div className="rounded-2xl border bg-card p-4 space-y-3 text-sm">
                        <div>
                            <div className="text-[11px] text-muted-foreground font-bold">{t.user_role === "instructor" ? "المدرس" : "الطالب"}</div>
                            <div className="font-black">{t.name}</div>
                            <div className="text-xs text-muted-foreground">{t.user_role === "guest" ? "زائر (مش مسجل)" : t.user_role === "instructor" ? "🧑‍🏫 مدرس على المنصة" : "طالب عنده حساب على المنصة"}</div>
                        </div>
                        <a href={`https://wa.me/2${t.phone}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 font-bold text-emerald-600" dir="ltr">
                            <Phone className="h-4 w-4" /> {t.phone}
                        </a>
                        {data.can_support && t.user_id && (
                            <Link href={`/admin/users?id=${t.user_id}`} className="inline-flex items-center gap-2 text-xs font-bold text-primary">
                                <User className="h-4 w-4" /> افتح حسابه
                            </Link>
                        )}
                        {data.account?.stopped && (
                            <div className="space-y-2 rounded-xl bg-rose-500/10 p-3 text-xs leading-5">
                                <p className="font-black text-rose-700 dark:text-rose-300">الحساب محظور من المنصة</p>
                                {data.can_support && (
                                    <>
                                        <p>{data.account.block?.reason ? `السبب: ${data.account.block.reason}` : "السبب مش متسجل (اتحظر قبل ما نسجّل الأسباب)."}</p>
                                        {data.account.block && <p className="text-muted-foreground">{data.account.block.by_name} • {fmt(data.account.block.at)}</p>}
                                        {t.assignee_id === data.me && !closed && (
                                            <Button size="sm" variant="secondary" className="h-9 w-full font-bold" disabled={busy} onClick={unblock}>فك الحظر</Button>
                                        )}
                                    </>
                                )}
                            </div>
                        )}
                        {platform && t.user_role === "guest" && (
                            <p className="rounded-xl bg-amber-500/10 p-3 text-xs leading-5">
                                {t.phone_accounts?.length ? `الرقم ده مسجل عندنا باسم ${t.phone_accounts.map((x: any) => x.name).join("، ")}. ` : ""}
                                مش داخل بحساب، فمش متأكدين هو مين. متغيّرش حاجة في أي حساب ولا تقوله بياناته. خليه يسجل دخول ويكلمنا من حسابه.
                            </p>
                        )}
                    </div>

                    {data.money && (
                        <div className="rounded-2xl border bg-card p-4 text-sm space-y-3">
                            {data.money.balance !== null && (
                                <div className="flex items-center justify-between font-black">
                                    <span>الرصيد</span>
                                    <span>{data.money.balance.toLocaleString("ar-EG")} ج.م</span>
                                </div>
                            )}
                            <div className="space-y-1.5 text-xs">
                                <div className="text-[11px] font-bold text-muted-foreground">{data.money.teacher ? "آخر طلبات السحب" : "آخر طلبات الشحن"}</div>
                                {data.money.requests.length === 0 && <p className="text-muted-foreground">مفيش</p>}
                                {data.money.requests.map((r) => (
                                    <div key={r.id} className="flex items-start justify-between gap-2">
                                        <span>
                                            <b>{r.amount.toLocaleString("ar-EG")} ج.م</b> • {day(r.at)}
                                            {r.from && <span className="block text-muted-foreground">من {r.from}</span>}
                                        </span>
                                        <b className={r.status === "pending" ? "text-amber-700 dark:text-amber-300" : r.status === "rejected" ? "text-rose-700 dark:text-rose-300" : "text-emerald-700 dark:text-emerald-300"}>{MONEY_STATUS[r.status] || r.status}</b>
                                    </div>
                                ))}
                            </div>
                            {data.money.purchases.length > 0 && (
                                <div className="space-y-1.5 text-xs">
                                    <div className="text-[11px] font-bold text-muted-foreground">آخر الاشتراكات</div>
                                    {data.money.purchases.map((p) => (
                                        <div key={p.course_id} className="flex items-start justify-between gap-2">
                                            <span className="min-w-0 truncate">{p.title}</span>
                                            <b className="shrink-0">{p.amount.toLocaleString("ar-EG")} ج.م</b>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}

                    <div className="rounded-2xl border bg-card p-4 text-sm">
                        <div className="text-[11px] text-muted-foreground font-bold mb-2">التفاصيل</div>
                        <dl className="divide-y">
                            <Row label="التصنيف" value={categoryLabel(t.category)} />
                            <Row label="اتفتحت" value={fmt(t.created_at)} />
                            {t.course_title && <Row label="الكورس" value={t.course_title} />}
                            {t.transferred_by_name && <Row label="حوّلها للمدرس" value={`${t.transferred_by_name} • ${fmt(t.transferred_at)}`} />}
                            {t.transfer_note && <Row label="ملاحظة التحويل" value={t.transfer_note} block />}
                            {t.instructor_first_reply_at && <Row label="أول رد من المدرس" value={`بعد ${dur(t.transferred_at, t.instructor_first_reply_at)}`} />}
                            {t.returned_count > 0 && <Row label="اترجعت للمنصة" value={`${t.returned_count} مرة — ${t.return_reason || ""}`} block />}
                            {t.assignee_name && (!withTeacher || !platform || t.assignee_id !== t.instructor_id) && <Row label="الماسكها" value={t.assignee_name} />}
                            {!closed && <Row label="مستنية بقالها" value={dur(t.created_at, Date.now())} />}
                            {closed && (
                                <>
                                    <Row label="النتيجة" value={t.outcome === "unsolved" ? "❌ متحلتش" : "✅ اتحلت"} />
                                    <Row label="قفلها" value={t.closed_by_name} />
                                    <Row label="المدة كلها" value={dur(t.created_at, t.closed_at)} />
                                    <Row label="اللي حصل" value={t.resolution} block />
                                    {t.resolution_public && <Row label="اتقال للطالب" value={t.resolution_public} block />}
                                    <Row label="تقييم العميل" value={t.rating ? `${"⭐".repeat(t.rating.stars)} (${t.rating.stars}/5)${t.rating.text ? ` — ${t.rating.text}` : ""}` : "لسه مقيّمش"} block={!!t.rating?.text} />
                                    <Row label="الطالب شاف القفل" value={notified ? `أيوه • ${fmt(notified.at)}` : "لسه"} />
                                </>
                            )}
                        </dl>
                    </div>

                    {data.student_exams.length > 0 && (
                        <div className="rounded-2xl border bg-card p-4 text-sm space-y-2">
                            <div className="text-[11px] text-muted-foreground font-bold">امتحانات الطالب{platform ? "" : " في كورسك"}</div>
                            {data.student_exams.map((e) => (
                                <div key={`${e.course_id}_${e.lesson_id}`} className="flex items-center justify-between gap-2 text-xs">
                                    <div className="min-w-0">
                                        <div className="font-bold truncate">{e.title}</div>
                                        {platform && <div className="text-muted-foreground truncate">{e.course_title}</div>}
                                    </div>
                                    <span className="shrink-0 font-black">{e.needs_grading ? "مستني تصحيح" : `${e.score}%`}{e.attempt > 1 ? ` • محاولة ${e.attempt}` : ""}</span>
                                </div>
                            ))}
                        </div>
                    )}

                    <div className="rounded-2xl border bg-card p-4">
                        <div className="text-[11px] text-muted-foreground font-bold mb-2">السجل</div>
                        <ol className="relative border-s ps-3 space-y-3">
                            {data.events
                                .filter((e) => e.type !== "note")
                                .map((e) => (
                                    <li key={e.id} className="text-xs">
                                        <span className="absolute -start-1 mt-1 h-2 w-2 rounded-full bg-primary/60" />
                                        <b>{EV_LABEL[e.type] || e.type}</b>
                                        {e.by_name ? <span className="text-muted-foreground"> • {e.by_name}</span> : null}
                                        {e.text && <div className="mt-0.5">{e.text}</div>}
                                        <div className="text-muted-foreground">{fmt(e.at)}</div>
                                    </li>
                                ))}
                        </ol>
                    </div>
                </div>
            </div>

            {/* close */}
            <Dialog open={dialog === "close"} onOpenChange={(o) => !o && setDialog(null)}>
                <DialogContent className="font-arabic" dir="rtl">
                    <DialogHeader>
                        <DialogTitle>قفل #{t.number}</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-3">
                        <div className="grid grid-cols-2 gap-2">
                            <button onClick={() => setOutcome("solved")} className={`rounded-xl p-3 font-bold text-sm flex items-center justify-center gap-2 ${outcome === "solved" ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-500/50" : "bg-muted"}`}>
                                <CheckCircle2 className="h-4 w-4" /> اتحلت
                            </button>
                            <button onClick={() => setOutcome("unsolved")} className={`rounded-xl p-3 font-bold text-sm flex items-center justify-center gap-2 ${outcome === "unsolved" ? "bg-zinc-500/20 ring-1 ring-zinc-500/50" : "bg-muted"}`}>
                                <XCircle className="h-4 w-4" /> متحلتش
                            </button>
                        </div>
                        <Textarea value={resolution} onChange={(e) => setResolution(e.target.value)} placeholder="إيه اللي حصل؟ (للسجل، الطالب مش هيشوفه)" />
                        <Input value={publicText} onChange={(e) => setPublicText(e.target.value)} maxLength={300} placeholder="رسالة قصيرة للطالب (اختياري)" />
                    </div>
                    <DialogFooter className="gap-2">
                        <Button
                            disabled={busy || resolution.trim().length < 5}
                            onClick={async () => {
                                if (await act("close", { outcome, text: resolution, publicText })) setDialog(null)
                            }}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                            اقفل
                        </Button>
                        <Button variant="outline" onClick={() => setDialog(null)}>
                            رجوع
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* transfer to teacher */}
            <Dialog open={dialog === "transfer"} onOpenChange={(o) => !o && setDialog(null)}>
                <DialogContent className="font-arabic" dir="rtl">
                    <DialogHeader>
                        <DialogTitle>تحويل الشكوى للمدرس</DialogTitle>
                        <DialogDescription>الطالب هيعرف إن الشكوى اتحولت لمستر الكورس وهيرد عليه في نفس المحادثة. هتتحسبلك محلولة، ولو المدرس رجّعها ترجعلك. ولو ما ردش في 24 ساعة هتظهرلك متأخرة.</DialogDescription>
                    </DialogHeader>
                    <div className="space-y-2">
                        <div className="text-xs font-bold">الكورس اللي الشكوى تخصه</div>
                        {data.student_courses.map((c) => (
                            <button key={c.course_id} onClick={() => setPick(c.course_id)} className={`w-full text-right rounded-xl px-3 py-2.5 text-sm font-bold ${pick === c.course_id ? "bg-indigo-500/15 ring-1 ring-indigo-500 text-indigo-700 dark:text-indigo-300" : "bg-muted/60"}`}>
                                {c.title}
                            </button>
                        ))}
                        <Textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} placeholder="ملاحظة للمدرس (اختياري) — مثلاً: الطالب بيطلب إعادة امتحان الوحدة الأولى" />
                    </div>
                    <DialogFooter className="gap-2">
                        <Button
                            disabled={busy || !pick}
                            onClick={async () => {
                                if (await act("transfer", { courseId: pick, text: reason })) setDialog(null)
                            }}
                            className="bg-indigo-600 hover:bg-indigo-700 text-white"
                        >
                            حوّل
                        </Button>
                        <Button variant="outline" onClick={() => setDialog(null)}>
                            إلغاء
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* support → department, department → support */}
            <Dialog open={dialog === "dept"} onOpenChange={(o) => !o && setDialog(null)}>
                <DialogContent className="font-arabic" dir="rtl">
                    <DialogHeader>
                        <DialogTitle>{data.can_support ? "تحويل التذكرة لقسم" : "رجّع التذكرة للدعم"}</DialogTitle>
                        <DialogDescription>{data.can_support ? "القسم هيكلم العميل في نفس المحادثة، وإنت هتفضل شايف التذكرة." : "اللي حوّلها من الدعم هيكمل مع العميل."}</DialogDescription>
                    </DialogHeader>
                    <div className="space-y-2">
                        {data.can_support &&
                            (Object.keys(TICKET_DEPTS) as TicketDept[]).map((k) => (
                                <button key={k} onClick={() => setPick(k)} className={`w-full rounded-xl px-3 py-2.5 text-right text-sm ${pick === k ? "bg-primary/10 ring-1 ring-primary" : "bg-muted/60"}`}>
                                    <b>{TICKET_DEPTS[k].label}</b> <span className="text-xs text-muted-foreground">{TICKET_DEPTS[k].hint}</span>
                                </button>
                            ))}
                        <Textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} placeholder={data.can_support ? "المطلوب منهم (العميل مش هيشوفه)" : "عملت إيه، أو رجّعتها ليه (العميل مش هيشوفه)"} />
                    </div>
                    <DialogFooter className="gap-2">
                        <Button
                            disabled={busy || reason.trim().length < 3 || (data.can_support && !pick)}
                            onClick={async () => {
                                if (await act("dept", { dept: pick, text: reason })) setDialog(null)
                            }}
                        >
                            {data.can_support ? "حوّل" : "رجّعها"}
                        </Button>
                        <Button variant="outline" onClick={() => setDialog(null)}>
                            إلغاء
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* teacher sends it back */}
            <Dialog open={dialog === "return"} onOpenChange={(o) => !o && setDialog(null)}>
                <DialogContent className="font-arabic" dir="rtl">
                    <DialogHeader>
                        <DialogTitle>رجّع الطلب لدعم المنصة</DialogTitle>
                        <DialogDescription>لو الشكوى مش تبعك (مثلاً مشكلة دفع أو حساب). الطالب هيعرف إن دعم المنصة هيكمل معاه.</DialogDescription>
                    </DialogHeader>
                    <Textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} placeholder="السبب — مثلاً: دي مشكلة في شحن المحفظة مش في الكورس" />
                    <DialogFooter className="gap-2">
                        <Button
                            disabled={busy || reason.trim().length < 5}
                            onClick={async () => {
                                if (await act("return", { text: reason })) setDialog(null)
                            }}
                        >
                            رجّعه
                        </Button>
                        <Button variant="outline" onClick={() => setDialog(null)}>
                            إلغاء
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* retake */}
            <Dialog open={dialog === "retake"} onOpenChange={(o) => !o && setDialog(null)}>
                <DialogContent className="font-arabic" dir="rtl">
                    <DialogHeader>
                        <DialogTitle>السماح بإعادة امتحان</DialogTitle>
                        <DialogDescription>نتيجة الطالب القديمة هتفضل محفوظة، والمحاولة الجديدة هتظهر في ملفه عند المدرس ومكتوب مين سمح بيها والسبب.</DialogDescription>
                    </DialogHeader>
                    <div className="space-y-2">
                        <div className="text-xs font-bold">الامتحان</div>
                        {data.student_exams.map((e) => {
                            const k = `${e.course_id}|${e.lesson_id}`
                            return (
                                <button key={k} onClick={() => setPick(k)} className={`w-full text-right rounded-xl px-3 py-2.5 text-sm ${pick === k ? "bg-violet-500/15 ring-1 ring-violet-500" : "bg-muted/60"}`}>
                                    <div className="font-bold">{e.title}</div>
                                    <div className="text-xs text-muted-foreground">
                                        {platform ? `${e.course_title} • ` : ""}
                                        {e.needs_grading ? "مستني تصحيح" : `${e.score}%`} • محاولة {e.attempt}
                                    </div>
                                </button>
                            )
                        })}
                        <div className="text-xs font-bold pt-1">السبب</div>
                        <div className="flex flex-wrap gap-2">
                            {RETAKE_REASONS.map((r) => (
                                <button key={r} type="button" onClick={() => setReason(r)} className={`text-xs font-bold rounded-full px-3 py-1.5 ${reason === r ? "bg-violet-600 text-white" : "bg-muted"}`}>
                                    {r}
                                </button>
                            ))}
                        </div>
                        <Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="أو اكتب السبب" />
                    </div>
                    <DialogFooter className="gap-2">
                        <Button
                            disabled={busy || !pick || reason.trim().length < 3}
                            onClick={async () => {
                                const [courseId, lessonId] = pick.split("|")
                                if (await act("retake", { courseId, lessonId, text: reason })) {
                                    toast.success("اتسمح بالإعادة، والطالب اتبعتله رسالة في المحادثة")
                                    setDialog(null)
                                }
                            }}
                            className="bg-violet-600 hover:bg-violet-700 text-white"
                        >
                            اسمح بالإعادة
                        </Button>
                        <Button variant="outline" onClick={() => setDialog(null)}>
                            إلغاء
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    )
}
