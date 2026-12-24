"use client"

import { MessageCircle, Phone, X, Bot, Send, Sparkles, User, ArrowRight, Loader2, Headset, RotateCcw, ImagePlus } from "lucide-react"
import { useCallback, useEffect, useState, useRef, type ReactNode } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useSupportSettings } from "@/hooks/use-support-settings"
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@/components/ui/popover"
import { auth } from "@/lib/firebase/config"
import { onAuthStateChanged } from "firebase/auth"
import { db } from "@/lib/firebase/config"
import { doc, getDoc } from "firebase/firestore"
import { MAX_CHAT_IMAGES, categoriesFor, categoryLabel, normalizePhone, parseIntake, type Intake } from "@/lib/ticket-categories"

type Role = "user" | "assistant" | "agent" | "system"
interface ChatMessage {
    id: string
    role: Role
    text: string
    time: string
    by_name?: string | null
    by_team?: string | null
    by_member?: boolean
    image?: string | null
}
type ChatState = "bot" | "ticket" | "closed"
type ServerChat = { state: ChatState; intake: Intake | null; ticket_number: number | null; agent_name: string | null; can_rate?: boolean; rating?: number | null; messages: { role: Role; text: string; at: number; by_name: string | null; by_team?: string | null; by_member?: boolean; image?: string | null }[] }

const TEACHER_SUGGESTIONS = [
    "إزاي أعمل كورس جديد؟ 🧑‍🏫",
    "إزاي أرفع الفيديوهات؟ ⬆️",
    "نسبة المنصة وسحب الأرباح 💰",
    "الفرق بين الباقات 👑",
    "إزاي أعمل امتحان؟ 📝",
]
const QUICK_SUGGESTIONS = [
    "طرق شحن المحفظة والدفع 💳",
    "المختبرات الافتراضية 🧪",
    "نسبة عمولة المدرسين 👨‍🏫",
    "سياسة استرداد الأموال 🔄",
    "تقارير أولياء الأمور 📊"
]

/**
 * One chat = one problem. The session id lives in localStorage so the conversation survives refreshes and
 * reopening the site; the server keeps the messages (and prefixes the id with the user id when logged in).
 */
const SID_KEY = "manara_chat_sid"
const INTAKE_KEY = "manara_chat_intake"
/** Browser storage is per account: switching accounts on the same browser never shows another account's chat. */
let chatOwner = "" // set once Firebase says who is signed in ("guest" when nobody)
const sidKey = () => `${SID_KEY}_${chatOwner || "guest"}`
const intakeKey = () => `${INTAKE_KEY}_${chatOwner || "guest"}`
const newSid = () => (crypto.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/-/g, "")
function getSid(): string {
    try {
        let id = localStorage.getItem(sidKey())
        if (!id || !/^[A-Za-z0-9_-]{8,64}$/.test(id)) {
            id = newSid()
            localStorage.setItem(sidKey(), id)
        }
        return id
    } catch {
        return newSid()
    }
}

const fmtTime = (ms?: number) => new Date(ms || Date.now()).toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" })
const WELCOME: ChatMessage = {
    id: "welcome",
    role: "assistant",
    text: "أهلاً بك في أكاديمية المنارة! 🌟 أنا آلي المنصة الذكي، جاهز للإجابة الفورية على كافة استفساراتك حول الكورسات، شحن المحفظة، والمختبرات الافتراضية.",
    time: "",
}
const greeting = (i: Intake): ChatMessage => ({
    id: "greeting",
    role: "assistant",
    text: `أهلاً ${i.name.split(" ")[0]} 👋\nنوع المشكلة: **${categoryLabel(i.category)}**\n\nاحكيلي شكوتك بالتفصيل وأنا هحاول أحلها، ولو معرفتش هحوّلها لفريق دعم المنصة.`,
    time: "",
})

/** Only http(s) links are ever rendered as anchors. */
function safeHref(url: string): string | null {
    try {
        const u = new URL(url)
        return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null
    } catch {
        return null
    }
}

/** Inline markdown: **bold**, [label](url) and bare URLs. Everything else stays plain text (React escapes it). */
function renderInline(text: string, keyBase: string): ReactNode[] {
    const out: ReactNode[] = []
    const re = /\*\*([^*]+)\*\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s)]+)/g
    let last = 0
    let m: RegExpExecArray | null
    let i = 0
    while ((m = re.exec(text))) {
        if (m.index > last) out.push(text.slice(last, m.index))
        const key = `${keyBase}-${i++}`
        if (m[1] !== undefined) {
            out.push(<strong key={key} className="font-extrabold text-foreground">{m[1]}</strong>)
        } else {
            const href = safeHref(m[3] ?? m[4])
            const label = m[2] ?? "رابط"
            out.push(
                href ? (
                    <a
                        key={key}
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 mx-0.5 px-2 py-0.5 rounded-full bg-primary/10 text-primary text-[12px] font-bold no-underline hover:bg-primary/20 align-middle whitespace-nowrap"
                    >
                        {label} ↗
                    </a>
                ) : (
                    label
                ),
            )
        }
        last = re.lastIndex
    }
    if (last < text.length) out.push(text.slice(last))
    return out
}

function FormattedMessage({ text, isUser }: { text: string; isUser: boolean }) {
    if (isUser) {
        // dir="auto": English messages read left-to-right inside the RTL widget
        return <p dir="auto" className="leading-relaxed m-0 text-sm font-medium text-start">{text}</p>
    }

    const lines = text.split("\n")
    return (
        <div className="space-y-1.5 leading-relaxed text-[13px] sm:text-sm font-arabic break-words">
            {lines.map((line, idx) => {
                if (!line.trim()) {
                    return <div key={idx} className="h-1.5" />
                }

                // Bullet point detection ("**bold**" at line start is not a bullet)
                const isBullet = line.startsWith("•") || (line.startsWith("*") && !line.startsWith("**")) || line.startsWith("- ")
                const cleanLine = isBullet ? line.replace(/^([•\*\-]\s*)/, "") : line
                const content = renderInline(cleanLine, String(idx))

                if (isBullet) {
                    return (
                        <div key={idx} dir="auto" className="flex items-start gap-2 ms-1">
                            <span className="text-primary mt-0.5 font-bold text-sm select-none shrink-0">•</span>
                            <span className="flex-1 text-foreground/90 text-start">{content}</span>
                        </div>
                    )
                }

                return (
                    <p key={idx} dir="auto" className="m-0 text-foreground/90 text-start">
                        {content}
                    </p>
                )
            })}
        </div>
    )
}

export function SupportButton() {
    const [isOpen, setIsOpen] = useState(false)
    const [activeTab, setActiveTab] = useState<"menu" | "ai-chat">("menu")
    const { settings: contacts } = useSupportSettings()

    const [messages, setMessages] = useState<ChatMessage[]>([WELCOME])
    const [inputValue, setInputValue] = useState("")
    const [isTyping, setIsTyping] = useState(false)
    const chatEndRef = useRef<HTMLDivElement>(null)
    const [intake, setIntake] = useState<Intake | null>(null)
    const [form, setForm] = useState({ name: "", phone: "", category: "" })
    const [formError, setFormError] = useState("")
    const [escalating, setEscalating] = useState(false)
    const [chatState, setChatState] = useState<ChatState>("bot")
    const [ticketNo, setTicketNo] = useState<number | null>(null)
    const [agentName, setAgentName] = useState<string | null>(null)
    const [unread, setUnread] = useState(false)
    const [uploading, setUploading] = useState(false)
    const fileRef = useRef<HTMLInputElement>(null)
    const lastCount = useRef(0)
    const openRef = useRef(false)
    openRef.current = isOpen && activeTab === "ai-chat"

    // Other pages can open the chat on a topic: window.dispatchEvent(new CustomEvent("manara:support", { detail: { category: "exam" } }))
    useEffect(() => {
        const onOpen = (e: Event) => {
            const cat = (e as CustomEvent<{ category?: string }>).detail?.category
            setActiveTab("ai-chat")
            setIsOpen(true)
            if (cat) setForm((f) => (f.category ? f : { ...f, category: cat }))
        }
        window.addEventListener("manara:support", onOpen)
        return () => window.removeEventListener("manara:support", onOpen)
    }, [])

    /** The server is the source of truth: rebuild the view from it. */
    const applyChat = useCallback((c: ServerChat | null) => {
        if (!c) return
        const i = c.intake ? parseIntake(c.intake) : null
        if (i) {
            setIntake(i)
            setForm((f) => ({ ...f, name: i.name, phone: i.phone, category: i.category }))
        }
        setChatState(c.state)
        setTicketNo(c.ticket_number)
        setAgentName(c.agent_name)
        setRate((r) => ({ ...r, can: !!c.can_rate, done: c.rating || 0 }))
        const list: ChatMessage[] = c.messages.map((m, k) => ({ id: `s${k}_${m.at}`, role: m.role, text: m.text, time: fmtTime(m.at), by_name: m.by_name, by_team: m.by_team || null, by_member: m.by_member, image: m.image || null }))
        if (list.length > lastCount.current && lastCount.current > 0 && !openRef.current && list.slice(lastCount.current).some((m) => m.role === "agent" || m.role === "system")) setUnread(true)
        lastCount.current = list.length
        setMessages([WELCOME, ...(i ? [greeting(i)] : []), ...list])
    }, [])

    // rating the help after the complaint is closed (once, optional)
    const [rate, setRate] = useState({ can: false, done: 0, stars: 0, text: "", sending: false })
    const sendRating = async () => {
        if (!rate.stars || rate.sending) return
        setRate((r) => ({ ...r, sending: true }))
        try {
            const res = await fetch("/api/support/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ session_id: getSid(), action: "rate", stars: rate.stars, text: rate.text }) })
            if (!res.ok) throw new Error()
            setRate((r) => ({ ...r, can: false, done: r.stars, sending: false }))
        } catch {
            setRate((r) => ({ ...r, sending: false }))
        }
    }

    const sync = useCallback(async () => {
        try {
            const who = chatOwner
            if (!who) return
            const res = await fetch("/api/support/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ session_id: getSid() }) })
            if (!res.ok) return
            const d = await res.json()
            if (who !== chatOwner) return // account switched while this was loading
            // the student's chat lives on another device / old session → continue it here
            if (d.sid && /^[A-Za-z0-9_-]{8,64}$/.test(d.sid)) {
                localStorage.setItem(sidKey(), d.sid)
                if (d.chat?.intake) localStorage.setItem(intakeKey(), JSON.stringify({ sid: d.sid, intake: d.chat.intake }))
            }
            if (d.reset) {
                localStorage.setItem(sidKey(), newSid())
                setIntake(null)
                setForm((f) => ({ ...f, category: "" }))
                setChatState("bot")
                setTicketNo(null)
                setAgentName(null)
                lastCount.current = 0
                setRate({ can: false, done: 0, stars: 0, text: "", sending: false })
                setMessages([WELCOME])
                return
            }
            if (d.chat) applyChat(d.chat)
        } catch {}
    }, [applyChat])

    // Which account is using this browser. A switch (logout, login, another account) wipes the view and loads that account's own chat.
    const [owner, setOwner] = useState<string | null>(null)
    const [role, setRole] = useState<string | null>(null)
    const isTeacher = role === "instructor"
    useEffect(() => {
        try {
            // the old shared keys (before chats were split per account) could leak a chat to the next account
            localStorage.removeItem(SID_KEY)
            localStorage.removeItem(INTAKE_KEY)
        } catch {}
        return onAuthStateChanged(auth, async (u) => {
            let r: string | null = null
            if (u) r = await getDoc(doc(db, "profiles", u.uid)).then((s) => (s.exists() ? (s.data().role as string) : null)).catch(() => null)
            setRole(r)
            setOwner(u?.uid || "guest")
        })
    }, [])

    // Restore the conversation after a refresh / reopening the site / switching account
    useEffect(() => {
        if (!owner) return
        chatOwner = owner
        setIntake(null)
        setForm({ name: "", phone: "", category: "" })
        setChatState("bot")
        setTicketNo(null)
        setAgentName(null)
        setUnread(false)
        setRate({ can: false, done: 0, stars: 0, text: "", sending: false })
        setInputValue("")
        lastCount.current = 0
        setMessages([WELCOME])
        try {
            const saved = JSON.parse(localStorage.getItem(intakeKey()) || "null")
            if (saved?.sid === getSid()) {
                const i = parseIntake(saved.intake)
                if (i) {
                    setIntake(i)
                    setForm({ name: i.name, phone: i.phone, category: i.category })
                    setMessages([WELCOME, greeting(i)])
                }
            } else if (saved?.intake) {
                // previous chat finished: keep name/phone, ask for the problem type again
                setForm({ name: saved.intake.name || "", phone: saved.intake.phone || "", category: "" })
            }
        } catch {}
        sync()
    }, [owner, sync])

    // While the support team has the ticket, pick up their replies
    useEffect(() => {
        if (chatState !== "ticket") return
        const i = setInterval(sync, isOpen ? 5000 : 30000)
        return () => clearInterval(i)
    }, [chatState, isOpen, sync])

    useEffect(() => {
        if (isOpen && activeTab === "ai-chat") {
            setUnread(false)
            sync()
        }
    }, [isOpen, activeTab, sync])

    const saveIntake = () => {
        const parsed = parseIntake(form)
        if (!parsed) {
            setFormError(!form.name.trim() || form.name.trim().length < 2 ? "اكتب اسمك" : !normalizePhone(form.phone) ? "رقم الموبايل مش صحيح (مثال: 01012345678)" : "اختار نوع المشكلة")
            return
        }
        setFormError("")
        setIntake(parsed)
        localStorage.setItem(intakeKey(), JSON.stringify({ sid: getSid(), intake: parsed }))
        setMessages([WELCOME, greeting(parsed)])
    }

    /** Previous problem is over → fresh chat, fresh form (name/phone prefilled). */
    const startNewChat = () => {
        // tell the server the old chat is done, so it doesn't come back on another device
        fetch("/api/support/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ session_id: getSid(), action: "dismiss" }) }).catch(() => {})
        localStorage.setItem(sidKey(), newSid())
        setIntake(null)
        setForm((f) => ({ ...f, category: "" }))
        setChatState("bot")
        setTicketNo(null)
        setAgentName(null)
        setRate({ can: false, done: 0, stars: 0, text: "", sending: false })
        lastCount.current = 0
        setMessages([WELCOME])
    }

    const escalate = async () => {
        if (!intake || escalating) return
        setEscalating(true)
        try {
            const res = await fetch("/api/support/tickets", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ session_id: getSid(), intake }),
            })
            const data = await res.json()
            if (!res.ok) throw new Error(data.error)
            applyChat(data.chat)
        } catch (e: any) {
            setMessages((p) => [...p, { id: String(Date.now()), role: "system", text: e?.message || "معرفتش أسجل الشكوى دلوقتي، جرّب تاني أو كلّمنا واتساب.", time: fmtTime() }])
        } finally {
            setEscalating(false)
        }
    }

    useEffect(() => {
        if (activeTab === "ai-chat") {
            chatEndRef.current?.scrollIntoView({ behavior: "smooth" })
        }
    }, [messages, isTyping, activeTab])

    const whatsappLink = `https://wa.me/${contacts.phone}`
    const supportEmail = contacts.email

    const handleSendMessage = async (textToSend?: string) => {
        const query = (textToSend || inputValue).trim()
        if (!query || isTyping || chatState === "closed") return

        setMessages((prev) => [...prev, { id: String(Date.now()), role: "user", text: query, time: fmtTime() }])
        setInputValue("")
        setIsTyping(chatState === "bot" || (chatState === "ticket" && !agentName))

        try {
            const res = await fetch("/api/ai/support", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ message: query, session_id: getSid(), intake }),
            })
            const data = await res.json()
            if (data.chat) applyChat(data.chat)
            else if (data.reply) setMessages((prev) => [...prev, { id: String(Date.now() + 1), role: "assistant", text: data.reply, time: fmtTime() }])
        } catch {
            setMessages((prev) => [...prev, { id: String(Date.now() + 1), role: "system", text: "الرسالة موصلتش، اتأكد من النت وجرب تاني.", time: fmtTime() }])
        } finally {
            setIsTyping(false)
        }
    }

    const inTicket = chatState === "ticket"
    const closed = chatState === "closed"
    const imagesUsed = messages.filter((m) => m.image).length
    const uploadImage = async (file?: File | null) => {
        if (!file || uploading) return
        if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return alertMsg("مسموح بالصور بس (PNG أو JPG أو WEBP)")
        if (file.size > 5 * 1024 * 1024) return alertMsg("الصورة أكبر من 5 ميجا")
        if (imagesUsed >= MAX_CHAT_IMAGES) return alertMsg(`الحد الأقصى ${MAX_CHAT_IMAGES} صور في المحادثة`)
        setUploading(true)
        try {
            const res = await fetch("/api/support/image", { method: "POST", headers: { "Content-Type": file.type, "x-session-id": getSid() }, body: file })
            const d = await res.json().catch(() => ({}))
            if (!res.ok) throw new Error(d.error || "معرفناش نرفع الصورة")
            applyChat(d.chat)
        } catch (e: any) {
            alertMsg(e.message)
        } finally {
            setUploading(false)
        }
    }
    const alertMsg = (text: string) => setMessages((p) => [...p, { id: String(Date.now()), role: "system", text, time: fmtTime() }])

    // a teacher's team member asks his teacher; platform support talks to the teacher only
    if (role === "teacher_assistant") return null

    return (
        <div className="fixed bottom-6 right-6 z-50 flex flex-col items-end gap-4 animate-in fade-in slide-in-from-bottom-4 duration-500 font-arabic">
            <Popover open={isOpen} onOpenChange={setIsOpen}>
                <PopoverTrigger asChild>
                    <Button
                        size="icon"
                        className="h-14 w-14 rounded-full shadow-2xl hover:scale-110 transition-transform bg-primary text-primary-foreground border-4 border-background relative"
                    >
                        {isOpen ? <X className="h-6 w-6" /> : <MessageCircle className="h-6 w-6" />}
                        <span className="absolute -top-1 -right-1 flex h-4 w-4">
                            <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${unread ? "bg-red-400" : "bg-emerald-400"}`}></span>
                            <span className={`relative inline-flex rounded-full h-4 w-4 border-2 border-background ${unread ? "bg-red-500" : "bg-emerald-500"}`}></span>
                        </span>
                    </Button>
                </PopoverTrigger>

                <PopoverContent
                    side="top"
                    align="end"
                    className={`p-0 overflow-hidden border-2 mb-2 font-arabic transition-all duration-300 shadow-2xl rounded-2xl bg-card text-card-foreground ${
                        activeTab === "ai-chat" ? "w-[360px] sm:w-[420px] h-[550px]" : "w-80"
                    }`}
                    sideOffset={10}
                >
                    {/* Header */}
                    <div className={`p-4 text-white flex items-center justify-between shadow-md ${inTicket ? "bg-gradient-to-l from-sky-700 to-indigo-900" : "bg-gradient-to-l from-primary via-primary/95 to-indigo-900"}`}>
                        <div className="flex items-center gap-3">
                            {activeTab === "ai-chat" && (
                                <button
                                    onClick={() => setActiveTab("menu")}
                                    className="p-1.5 hover:bg-white/20 rounded-xl transition-colors text-white"
                                    title="رجوع للقائمة"
                                >
                                    <ArrowRight className="h-5 w-5" />
                                </button>
                            )}
                            <div className="h-10 w-10 rounded-xl bg-white/15 backdrop-blur-sm border border-white/20 flex items-center justify-center font-bold shadow-inner">
                                {activeTab !== "ai-chat" ? <Sparkles className="h-5 w-5 text-amber-300" /> : inTicket ? <Headset className="h-5 w-5 text-sky-200" /> : <Bot className="h-5 w-5 text-emerald-300" />}
                            </div>
                            <div>
                                <h3 className="font-extrabold text-sm tracking-wide flex items-center gap-1.5">
                                    {activeTab !== "ai-chat" ? "مركز المساعدة والدعم" : inTicket ? `فريق دعم المنصة • شكوى #${ticketNo}` : closed ? "المحادثة خلصت" : "آلي منصة المنارة الذكي 🤖"}
                                </h3>
                                <div className="flex items-center gap-1.5 text-[11px] text-white/80 mt-0.5">
                                    <span className={`h-2 w-2 rounded-full ${closed ? "bg-zinc-400" : "bg-emerald-400 animate-pulse"}`}></span>
                                    <span>
                                        {activeTab !== "ai-chat" ? "فريق الدعم والرد الفوري" : inTicket ? (agentName ? `معاك ${agentName}` : "شكوتك متسجلة وهيترد عليك هنا") : closed ? "ابدأ محادثة جديدة لو محتاج حاجة" : "مساعد فوري متاح 24/7"}
                                    </span>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Menu View */}
                    {activeTab === "menu" && (
                        <div className="p-4 space-y-3 bg-background">
                            {/* AI Chat Option */}
                            <button
                                onClick={() => setActiveTab("ai-chat")}
                                className="w-full flex items-center gap-3 p-3.5 rounded-xl border border-primary/30 bg-primary/5 hover:bg-primary/10 transition-all group text-right shadow-sm"
                            >
                                <div className="h-10 w-10 flex items-center justify-center rounded-xl bg-primary text-primary-foreground font-bold group-hover:scale-110 transition-transform shadow-md shadow-primary/20">
                                    <Bot className="h-5 w-5" />
                                </div>
                                <div className="flex-1">
                                    <div className="flex items-center gap-1.5">
                                        <p className="text-sm font-bold text-foreground">تواصل مع آلي المنصة</p>
                                        <span className="text-[9px] bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-bold px-1.5 py-0.5 rounded-md">
                                            فوري AI
                                        </span>
                                    </div>
                                    <p className="text-[10px] text-muted-foreground mt-0.5">رد فوري وذكي على كل استفساراتك</p>
                                </div>
                            </button>

                            {/* WhatsApp Option */}
                            <a
                                href={whatsappLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center gap-3 p-3 rounded-xl border hover:bg-muted transition-colors group text-right"
                            >
                                <div className="h-10 w-10 flex items-center justify-center rounded-xl bg-green-500 text-white font-bold group-hover:scale-110 transition-transform shadow-md shadow-green-500/20">
                                    <Phone className="h-5 w-5" />
                                </div>
                                <div className="flex-1">
                                    <p className="text-sm font-bold text-foreground">واتساب الدعم الفني</p>
                                    <p className="text-[10px] text-muted-foreground">{contacts.phone || "فريق الدعم المباشر"}</p>
                                </div>
                            </a>

                            {/* Gmail Option */}
                            <a
                                href={`https://mail.google.com/mail/?view=cm&fs=1&to=${supportEmail}`}
                                target="_blank"
                                className="flex items-center gap-3 p-3 rounded-xl border hover:bg-muted transition-colors group text-right"
                            >
                                <div className="h-10 w-10 flex items-center justify-center rounded-xl bg-muted text-foreground group-hover:scale-110 transition-transform border">
                                    <MessageCircle className="h-5 w-5 text-primary" />
                                </div>
                                <div className="flex-1">
                                    <p className="text-sm font-bold text-foreground">مراسلتنا عبر البريد</p>
                                    <p className="text-[10px] text-muted-foreground italic">Gmail</p>
                                </div>
                            </a>

                            <p className="text-[10px] text-center text-muted-foreground pt-1">
                                الدعم الآلي متاح دائماً • الدعم البشري ٩ ص - ٩ م
                            </p>
                        </div>
                    )}

                    {/* Intake form: name, phone and category before every new chat */}
                    {activeTab === "ai-chat" && !intake && (
                        <div className="flex flex-col h-[480px] bg-background p-4 gap-3 overflow-y-auto" dir="rtl">
                            <p className="text-sm font-bold">قبل ما نبدأ، عرّفنا بيك علشان لو احتجنا نحوّل شكوتك لفريق الدعم يتواصلوا معاك:</p>
                            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="اسمك" maxLength={80} className="h-11" />
                            <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="رقم موبايلك (01xxxxxxxxx)" inputMode="tel" dir="ltr" className="h-11 text-right" />
                            <div className="text-xs font-bold text-muted-foreground">نوع المشكلة</div>
                            <div className="grid grid-cols-2 gap-2">
                                {categoriesFor(role).map((c) => (
                                    <button
                                        key={c.id}
                                        type="button"
                                        onClick={() => setForm({ ...form, category: c.id })}
                                        className={`text-xs font-bold rounded-xl border-2 px-2 py-2 text-right transition ${form.category === c.id ? "border-primary bg-primary/10" : "border-border hover:border-primary/50"}`}
                                    >
                                        {c.icon} {c.label}
                                    </button>
                                ))}
                            </div>
                            {formError && <p className="text-xs font-bold text-red-600">{formError}</p>}
                            <Button onClick={saveIntake} className="h-11 font-bold">
                                ابدأ المحادثة
                            </Button>
                        </div>
                    )}

                    {/* Chat View */}
                    {activeTab === "ai-chat" && intake && (
                        <div className="flex flex-col h-[480px] bg-background">
                            <div className="flex-1 p-4 overflow-y-auto space-y-3.5 text-sm custom-scrollbar">
                                {messages.map((msg) =>
                                    msg.role === "system" ? (
                                        <div key={msg.id} className="flex justify-center">
                                            <div className="max-w-[92%] text-center text-[12px] font-bold whitespace-pre-wrap rounded-xl px-3 py-2 bg-amber-50 text-amber-900 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-900">
                                                {msg.text}
                                            </div>
                                        </div>
                                    ) : (
                                        <div key={msg.id} className={`flex gap-2.5 ${msg.role === "user" ? "flex-row-reverse" : "flex-row"}`}>
                                            <div
                                                className={`h-8 w-8 rounded-full flex items-center justify-center shrink-0 text-xs font-bold shadow-sm ${
                                                    msg.role === "user" ? "bg-primary text-primary-foreground" : msg.role === "agent" ? "bg-sky-600 text-white" : "bg-emerald-600 text-white"
                                                }`}
                                            >
                                                {msg.role === "user" ? <User className="h-4 w-4" /> : msg.role === "agent" ? <Headset className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
                                            </div>
                                            <div
                                                className={`p-3.5 rounded-2xl max-w-[84%] transition-all ${
                                                    msg.role === "user"
                                                        ? "bg-gradient-to-l from-primary via-primary to-indigo-600 text-white rounded-tr-xs shadow-md"
                                                        : msg.role === "agent"
                                                          ? "bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-900 text-foreground rounded-tl-xs"
                                                          : "bg-muted/70 dark:bg-zinc-900 border border-border/80 text-foreground rounded-tl-xs shadow-xs"
                                                }`}
                                            >
                                                {msg.role === "agent" && <div className="text-[10px] font-black text-sky-700 dark:text-sky-300 mb-1">{msg.by_member ? msg.by_name : msg.by_team === "instructor" ? `مستر ${msg.by_name}` : `${msg.by_name} • دعم المنصة`}</div>}
                                                {msg.image ? (
                                                    <a href={`/api/support/image?path=${encodeURIComponent(msg.image)}&sid=${getSid()}`} target="_blank" rel="noopener noreferrer">
                                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                                        <img src={`/api/support/image?path=${encodeURIComponent(msg.image)}&sid=${getSid()}`} alt="صورة" className="rounded-xl max-h-52 w-auto" loading="lazy" />
                                                    </a>
                                                ) : (
                                                    <FormattedMessage text={msg.text} isUser={msg.role === "user"} />
                                                )}
                                                {msg.time && (
                                                    <div className={`text-[10px] mt-1.5 opacity-60 text-left font-sans ${msg.role === "user" ? "text-white/80" : "text-muted-foreground"}`}>{msg.time}</div>
                                                )}
                                            </div>
                                        </div>
                                    ),
                                )}

                                {isTyping && (
                                    <div className="flex gap-2.5 items-center text-muted-foreground text-xs p-1 animate-in fade-in">
                                        <div className="h-7 w-7 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
                                            <Bot className="h-4 w-4" />
                                        </div>
                                        <div className="flex items-center gap-2 bg-muted/70 dark:bg-zinc-900 border px-3 py-2 rounded-2xl rounded-tl-xs shadow-xs">
                                            <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                                            <span className="text-xs font-medium">الآلي يفكر ويكتب الرد...</span>
                                        </div>
                                    </div>
                                )}
                                <div ref={chatEndRef} />
                            </div>

                            {closed ? (
                                <div className="p-3 border-t bg-muted/30 space-y-2">
                                    {rate.can ? (
                                        <div className="rounded-xl bg-amber-500/10 p-2.5 space-y-2">
                                            <p className="text-xs text-center font-bold">إيه رأيك في المساعدة اللي اتقدمتلك؟</p>
                                            <div className="flex justify-center gap-1" dir="ltr">
                                                {[1, 2, 3, 4, 5].map((n) => (
                                                    <button key={n} type="button" aria-label={`${n} نجوم`} onClick={() => setRate((r) => ({ ...r, stars: n }))} className={`text-2xl leading-none transition ${n <= rate.stars ? "" : "grayscale opacity-30 hover:opacity-60"}`}>
                                                        ⭐
                                                    </button>
                                                ))}
                                            </div>
                                            {rate.stars > 0 && (
                                                <>
                                                    <textarea value={rate.text} onChange={(e) => setRate((r) => ({ ...r, text: e.target.value.slice(0, 500) }))} rows={2} placeholder={rate.stars <= 3 ? "إيه اللي كان ممكن يبقى أحسن؟ (اختياري)" : "حابب تقول حاجة؟ (اختياري)"} className="w-full rounded-lg border bg-background p-2 text-xs resize-none" />
                                                    <Button onClick={sendRating} disabled={rate.sending} size="sm" className="w-full h-9 font-bold">
                                                        {rate.sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "ابعت التقييم"}
                                                    </Button>
                                                </>
                                            )}
                                        </div>
                                    ) : rate.done ? (
                                        <p className="text-[11px] text-center text-emerald-700 dark:text-emerald-400 font-bold">شكراً على تقييمك {"⭐".repeat(rate.done)}</p>
                                    ) : null}
                                    <p className="text-[11px] text-center text-muted-foreground font-bold">المحادثة دي خلصت</p>
                                    <Button onClick={startNewChat} className="w-full h-11 font-bold gap-2">
                                        <RotateCcw className="h-4 w-4" /> ابدأ محادثة جديدة
                                    </Button>
                                </div>
                            ) : (
                                <>
                                    {!inTicket && messages.some((m) => m.role === "user") && (
                                        <div className="px-3 py-1.5 border-t bg-amber-50 dark:bg-amber-950/30 flex items-center justify-between gap-2 text-[11px]">
                                            <span className="font-bold text-amber-800 dark:text-amber-300">الآلي محلّش مشكلتك؟</span>
                                            <button onClick={escalate} disabled={escalating} className="font-bold bg-amber-500 hover:bg-amber-600 text-white rounded-full px-3 py-1 disabled:opacity-60">
                                                {escalating ? "بيتسجل..." : "ابعتها لفريق الدعم"}
                                            </button>
                                        </div>
                                    )}

                                    {!inTicket && (
                                        <div className="px-3 py-2 border-t bg-muted/20 flex gap-2 overflow-x-auto whitespace-nowrap no-scrollbar scroll-smooth">
                                            {(isTeacher ? TEACHER_SUGGESTIONS : QUICK_SUGGESTIONS).map((q, idx) => (
                                                <button
                                                    key={idx}
                                                    onClick={() => handleSendMessage(q)}
                                                    className="text-xs bg-card hover:bg-primary hover:text-primary-foreground border border-border/80 hover:border-primary px-3 py-1.5 rounded-full text-foreground transition-all shrink-0 font-medium shadow-2xs active:scale-95 cursor-pointer"
                                                >
                                                    {q}
                                                </button>
                                            ))}
                                        </div>
                                    )}

                                    <form
                                        onSubmit={(e) => {
                                            e.preventDefault()
                                            handleSendMessage()
                                        }}
                                        className="p-3 border-t bg-card/95 backdrop-blur-sm flex items-center gap-2"
                                    >
                                        <input
                                            ref={fileRef}
                                            type="file"
                                            accept="image/png,image/jpeg,image/webp"
                                            className="hidden"
                                            onChange={(e) => {
                                                uploadImage(e.target.files?.[0])
                                                e.target.value = ""
                                            }}
                                        />
                                        <Button
                                            type="button"
                                            size="icon"
                                            variant="ghost"
                                            className="h-11 w-11 rounded-xl shrink-0 relative"
                                            disabled={uploading || imagesUsed >= MAX_CHAT_IMAGES}
                                            onClick={() => fileRef.current?.click()}
                                            title={imagesUsed >= MAX_CHAT_IMAGES ? `وصلت للحد الأقصى (${MAX_CHAT_IMAGES} صور)` : `ابعت صورة (فاضلك ${MAX_CHAT_IMAGES - imagesUsed})`}
                                        >
                                            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-5 w-5" />}
                                        </Button>
                                        <Input
                                            value={inputValue}
                                            onChange={(e) => setInputValue(e.target.value)}
                                            placeholder={inTicket ? "اكتب رسالتك..." : "اكتب استفسارك هنا وسيجيبك الآلي فوراً..."}
                                            className="text-sm h-11 bg-muted/40 rounded-xl border border-input focus-visible:ring-2 focus-visible:ring-primary/20 px-3.5"
                                            disabled={isTyping}
                                            maxLength={500}
                                        />
                                        <Button
                                            type="submit"
                                            size="icon"
                                            className="h-11 w-11 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground shadow-md transition-transform hover:scale-105 active:scale-95 shrink-0"
                                            disabled={!inputValue.trim() || isTyping}
                                            title="إرسال"
                                        >
                                            <Send className="h-4 w-4" />
                                        </Button>
                                    </form>
                                </>
                            )}
                        </div>
                    )}
                </PopoverContent>
            </Popover>
        </div>
    )
}
