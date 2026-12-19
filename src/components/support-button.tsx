"use client"

import { MessageCircle, Phone, X, Bot, Send, Sparkles, User, ArrowRight, Loader2 } from "lucide-react"
import { useEffect, useState, useRef, type ReactNode } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useSupportSettings } from "@/hooks/use-support-settings"
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@/components/ui/popover"
import { TICKET_CATEGORIES, categoryLabel, normalizePhone, parseIntake, type Intake } from "@/lib/ticket-categories"

interface ChatMessage {
    id: string
    role: "user" | "assistant"
    text: string
    time: string
}

const QUICK_SUGGESTIONS = [
    "طرق شحن المحفظة والدفع 💳",
    "المختبرات الافتراضية 🧪",
    "نسبة عمولة المدرسين 👨‍🏫",
    "سياسة استرداد الأموال 🔄",
    "تقارير أولياء الأمور 📊"
]

/** One chat session per browser tab (n8n memory key). Server prefixes it with the user id when logged in. */
function getChatSessionId(): string {
    const KEY = "manara_chat_session_id"
    try {
        let id = sessionStorage.getItem(KEY)
        if (!id || !/^[A-Za-z0-9_-]{8,64}$/.test(id)) {
            id = crypto.randomUUID().replace(/-/g, "")
            sessionStorage.setItem(KEY, id)
        }
        return id
    } catch {
        return Math.random().toString(36).slice(2) + Date.now().toString(36)
    }
}

const INTAKE_KEY = "manara_chat_intake"
const TICKETS_KEY = "manara_support_tickets"
type StoredTicket = { id: string; token: string; number: number }

function readJSON<T>(key: string, fallback: T): T {
    try {
        const v = localStorage.getItem(key)
        return v ? (JSON.parse(v) as T) : fallback
    } catch {
        return fallback
    }
}
function storeTicket(t: StoredTicket) {
    const list = readJSON<StoredTicket[]>(TICKETS_KEY, []).filter((x) => x.id !== t.id)
    localStorage.setItem(TICKETS_KEY, JSON.stringify([...list, t].slice(-10)))
}
const nowTime = () => new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" })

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

    const [messages, setMessages] = useState<ChatMessage[]>([
        {
            id: "welcome",
            role: "assistant",
            text: "أهلاً بك في أكاديمية المنارة! 🌟 أنا آلي المنصة الذكي، جاهز للإجابة الفورية على كافة استفساراتك حول الكورسات، شحن المحفظة، والمختبرات الافتراضية.",
            time: "الآن"
        }
    ])
    const [inputValue, setInputValue] = useState("")
    const [isTyping, setIsTyping] = useState(false)
    const chatEndRef = useRef<HTMLDivElement>(null)
    const [intake, setIntake] = useState<Intake | null>(null)
    const [form, setForm] = useState({ name: "", phone: "", category: "" })
    const [formError, setFormError] = useState("")
    const [escalating, setEscalating] = useState(false)
    const [ticketNo, setTicketNo] = useState<number | null>(null)

    useEffect(() => {
        const saved = parseIntake(readJSON<any>(INTAKE_KEY, null))
        if (saved) {
            setIntake(saved)
            setForm({ name: saved.name, phone: saved.phone, category: saved.category })
        }
    }, [])

    const addBot = (text: string) => setMessages((prev) => [...prev, { id: String(Date.now() + Math.random()), role: "assistant", text, time: nowTime() }])

    // Tell the visitor when the support team closed one of their tickets.
    const checkTickets = async () => {
        const stored = readJSON<StoredTicket[]>(TICKETS_KEY, [])
        try {
            const res = await fetch("/api/support/tickets/status", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ tickets: stored.map(({ id, token }) => ({ id, token })) }),
            })
            const data = await res.json()
            const closed = new Set<string>()
            for (const t of data.tickets || []) {
                if (t.notify && t.message) {
                    addBot(t.message)
                    setActiveTab("ai-chat")
                    setIsOpen(true)
                }
                if (t.status === "closed") closed.add(t.id)
            }
            if (closed.size) localStorage.setItem(TICKETS_KEY, JSON.stringify(stored.filter((s) => !closed.has(s.id))))
        } catch {}
    }
    useEffect(() => {
        checkTickets()
        const i = setInterval(checkTickets, 120_000)
        return () => clearInterval(i)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
    useEffect(() => {
        if (isOpen) checkTickets()
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen])

    const saveIntake = () => {
        const parsed = parseIntake(form)
        if (!parsed) {
            setFormError(!form.name.trim() || form.name.trim().length < 2 ? "اكتب اسمك" : !normalizePhone(form.phone) ? "رقم الموبايل مش صحيح (مثال: 01012345678)" : "اختار نوع المشكلة")
            return
        }
        setFormError("")
        setIntake(parsed)
        localStorage.setItem(INTAKE_KEY, JSON.stringify(parsed))
        addBot(`أهلاً ${parsed.name.split(" ")[0]} 👋\nنوع المشكلة: **${categoryLabel(parsed.category)}**\n\nاحكيلي شكوتك بالتفصيل وأنا هحاول أحلها، ولو معرفتش هحوّلها لفريق دعم المنصة.`)
    }

    const escalate = async () => {
        if (!intake || escalating) return
        setEscalating(true)
        try {
            const res = await fetch("/api/support/tickets", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ session_id: getChatSessionId(), intake }),
            })
            const data = await res.json()
            if (!res.ok) throw new Error(data.error)
            storeTicket({ id: data.id, token: data.token, number: data.number })
            setTicketNo(data.number)
            addBot(
                data.existed
                    ? `📌 شكوتك متسجلة بالفعل عند فريق دعم المنصة برقم #${data.number}، وهيتواصلوا معاك على ${intake.phone}.`
                    : `📌 تمام، حوّلت شكوتك لفريق دعم المنصة برقم #${data.number}. هيتواصلوا معاك على ${intake.phone} في أقرب وقت، ولما تتحل هبلغك هنا.`,
            )
        } catch (e: any) {
            addBot(e?.message || "معرفتش أسجل الشكوى دلوقتي، جرّب تاني أو كلّمنا واتساب.")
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
        if (!query || isTyping) return

        const userMsg: ChatMessage = {
            id: String(Date.now()),
            role: "user",
            text: query,
            time: new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" })
        }

        setMessages(prev => [...prev, userMsg])
        setInputValue("")
        setIsTyping(true)

        try {
            const res = await fetch("/api/ai/support", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ message: query, session_id: getChatSessionId(), intake })
            })

            const data = await res.json()
            if (data.ticket?.id && data.ticket?.token) {
                storeTicket({ id: data.ticket.id, token: data.ticket.token, number: data.ticket.number })
                setTicketNo(data.ticket.number)
            }
            const replyMsg: ChatMessage = {
                id: String(Date.now() + 1),
                role: "assistant",
                text: data.reply || "عذراً، حدث خطأ بسيط. تفضل بمراسلتنا عبر واتساب للمساعدة الفورية.",
                time: new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" })
            }
            setMessages(prev => [...prev, replyMsg])
        } catch (error) {
            console.error("AI error:", error)
            setMessages(prev => [
                ...prev,
                {
                    id: String(Date.now() + 1),
                    role: "assistant",
                    text: "عذراً، لم أتمكن من الاتصال بالخادم الآن. يمكنك التواصل مباشرة عبر واتساب الدعم الفني.",
                    time: "الآن"
                }
            ])
        } finally {
            setIsTyping(false)
        }
    }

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
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                            <span className="relative inline-flex rounded-full h-4 w-4 bg-emerald-500 border-2 border-background"></span>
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
                    <div className="bg-gradient-to-l from-primary via-primary/95 to-indigo-900 p-4 text-white flex items-center justify-between shadow-md">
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
                                {activeTab === "ai-chat" ? <Bot className="h-5 w-5 text-emerald-300" /> : <Sparkles className="h-5 w-5 text-amber-300" />}
                            </div>
                            <div>
                                <h3 className="font-extrabold text-sm tracking-wide flex items-center gap-1.5">
                                    {activeTab === "ai-chat" ? "آلي منصة المنارة الذكي 🤖" : "مركز المساعدة والدعم"}
                                </h3>
                                <div className="flex items-center gap-1.5 text-[11px] text-white/80 mt-0.5">
                                    <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse"></span>
                                    <span>{activeTab === "ai-chat" ? "مساعد فوري متاح 24/7" : "فريق الدعم والرد الفوري"}</span>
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

                    {/* Intake form: name, phone and category before chatting */}
                    {activeTab === "ai-chat" && !intake && (
                        <div className="flex flex-col h-[480px] bg-background p-4 gap-3 overflow-y-auto" dir="rtl">
                            <p className="text-sm font-bold">قبل ما نبدأ، عرّفنا بيك علشان لو احتجنا نحوّل شكوتك لفريق الدعم يتواصلوا معاك:</p>
                            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="اسمك" maxLength={80} className="h-11" />
                            <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="رقم موبايلك (01xxxxxxxxx)" inputMode="tel" dir="ltr" className="h-11 text-right" />
                            <div className="text-xs font-bold text-muted-foreground">نوع المشكلة</div>
                            <div className="grid grid-cols-2 gap-2">
                                {TICKET_CATEGORIES.map((c) => (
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

                    {/* AI Chat View */}
                    {activeTab === "ai-chat" && intake && (
                        <div className="flex flex-col h-[480px] bg-background">
                            {/* Messages List */}
                            <div className="flex-1 p-4 overflow-y-auto space-y-3.5 text-sm custom-scrollbar">
                                {messages.map((msg) => (
                                    <div
                                        key={msg.id}
                                        className={`flex gap-2.5 ${msg.role === "user" ? "flex-row-reverse" : "flex-row"}`}
                                    >
                                        <div
                                            className={`h-8 w-8 rounded-full flex items-center justify-center shrink-0 text-xs font-bold shadow-sm ${
                                                msg.role === "user"
                                                    ? "bg-primary text-primary-foreground"
                                                    : "bg-emerald-600 text-white"
                                            }`}
                                        >
                                            {msg.role === "user" ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
                                        </div>
                                        <div
                                            className={`p-3.5 rounded-2xl max-w-[84%] transition-all ${
                                                msg.role === "user"
                                                    ? "bg-gradient-to-l from-primary via-primary to-indigo-600 text-white rounded-tr-xs shadow-md"
                                                    : "bg-muted/70 dark:bg-zinc-900 border border-border/80 text-foreground rounded-tl-xs shadow-xs"
                                            }`}
                                        >
                                            <FormattedMessage text={msg.text} isUser={msg.role === "user"} />
                                            <div
                                                className={`text-[10px] mt-1.5 opacity-60 text-left font-sans ${
                                                    msg.role === "user" ? "text-white/80" : "text-muted-foreground"
                                                }`}
                                            >
                                                {msg.time}
                                            </div>
                                        </div>
                                    </div>
                                ))}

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

                            {messages.some((m) => m.role === "user") && (
                                <div className="px-3 py-1.5 border-t bg-amber-50 dark:bg-amber-950/30 flex items-center justify-between gap-2 text-[11px]">
                                    {ticketNo ? (
                                        <span className="font-bold text-amber-800 dark:text-amber-300">📌 شكوتك عند فريق الدعم برقم #{ticketNo}</span>
                                    ) : (
                                        <>
                                            <span className="font-bold text-amber-800 dark:text-amber-300">الآلي محلّش مشكلتك؟</span>
                                            <button onClick={escalate} disabled={escalating} className="font-bold bg-amber-500 hover:bg-amber-600 text-white rounded-full px-3 py-1 disabled:opacity-60">
                                                {escalating ? "بيتسجل..." : "ابعتها لفريق الدعم"}
                                            </button>
                                        </>
                                    )}
                                </div>
                            )}

                            {/* Quick Suggestions Chips (No Scrollbar, smooth pills) */}
                            <div className="px-3 py-2 border-t bg-muted/20 flex gap-2 overflow-x-auto whitespace-nowrap no-scrollbar scroll-smooth">
                                {QUICK_SUGGESTIONS.map((q, idx) => (
                                    <button
                                        key={idx}
                                        onClick={() => handleSendMessage(q)}
                                        className="text-xs bg-card hover:bg-primary hover:text-primary-foreground border border-border/80 hover:border-primary px-3 py-1.5 rounded-full text-foreground transition-all shrink-0 font-medium shadow-2xs active:scale-95 cursor-pointer"
                                    >
                                        {q}
                                    </button>
                                ))}
                            </div>

                            {/* Input Area */}
                            <form
                                onSubmit={(e) => {
                                    e.preventDefault()
                                    handleSendMessage()
                                }}
                                className="p-3 border-t bg-card/95 backdrop-blur-sm flex items-center gap-2"
                            >
                                <Input
                                    value={inputValue}
                                    onChange={(e) => setInputValue(e.target.value)}
                                    placeholder="اكتب استفسارك هنا وسيجيبك الآلي فوراً..."
                                    className="text-sm h-11 bg-muted/40 rounded-xl border border-input focus-visible:ring-2 focus-visible:ring-primary/20 px-3.5"
                                    disabled={isTyping}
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
                        </div>
                    )}
                </PopoverContent>
            </Popover>
        </div>
    )
}
