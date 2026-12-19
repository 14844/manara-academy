"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { AlertCircle, CheckCircle2, FileText, Loader2, Timer, ArrowLeft, ArrowRight, ShieldAlert, WifiOff, MonitorSmartphone } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardFooter } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"

type Q = { id: string; text: string; imageUrl?: string; image_url?: string; options: string[]; type?: "mcq" | "essay"; points?: number }
export type FinishInfo = { score: number; needs_grading: boolean; answers: Record<string, any>; reason: string; maxed?: boolean }

type Props = {
    courseId: string
    lessonId: string
    title: string
    description?: string
    duration: string
    questions: Q[]
    type: "exam" | "assignment"
    onFinished: (info: FinishInfo) => void
}

const NO_PASTE = "ممنوع اللصق هنا - يجب كتابة الإجابة بنفسك"
const SAVE_EVERY = 2500
const HEARTBEAT = 15000
const MAX_INPUT_JUMP = 25 // one input event can't add more than this when a human types

const sidKey = (lessonId: string) => `exam_sid_${lessonId}`
const answered = (v: unknown) => (typeof v === "string" ? v.trim().length > 0 : v !== undefined && v !== null)

export function ExamRunner({ courseId, lessonId, title, description, duration, questions, type, onFinished }: Props) {
    const [phase, setPhase] = useState<"loading" | "intro" | "resume" | "busy" | "running" | "takenOver" | "done">("loading")
    const [rulesOpen, setRulesOpen] = useState(false)
    const [agree, setAgree] = useState(false)
    const [starting, setStarting] = useState(false)
    const [current, setCurrent] = useState(0)
    const [answers, setAnswers] = useState<Record<string, any>>({})
    const [visited, setVisited] = useState<Set<string>>(new Set())
    const [endsAt, setEndsAt] = useState(0)
    const [remaining, setRemaining] = useState(0)
    const [tabSwitches, setTabSwitches] = useState(0)
    const [offline, setOffline] = useState(false)
    const [missingOpen, setMissingOpen] = useState(false)
    const [confirmOpen, setConfirmOpen] = useState(false)
    const [submitting, setSubmitting] = useState(false)
    const [pasteWarn, setPasteWarn] = useState(0)

    const sid = useRef<string | null>(null)
    const offset = useRef(0)
    const dirty = useRef<Set<string>>(new Set())
    const typing = useRef<Record<string, { keys: number; blocked: number }>>({})
    const answersRef = useRef(answers)
    answersRef.current = answers
    const visitedRef = useRef(visited)
    visitedRef.current = visited
    const finishing = useRef(false)
    const lastTab = useRef(0)
    const lastContact = useRef(0)

    const api = useCallback(
        async (action: string, extra: Record<string, any> = {}) => {
            const res = await fetch("/api/courses/exams/attempt", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action, courseId, lessonId, sessionId: sid.current, ...extra }),
            })
            const data = await res.json().catch(() => ({}))
            return { ok: res.ok, status: res.status, data }
        },
        [courseId, lessonId],
    )

    const finish = useCallback(
        (data: any) => {
            if (finishing.current && phase === "done") return
            finishing.current = true
            sessionStorage.removeItem(sidKey(lessonId))
            setPhase("done")
            const r = data?.result || {}
            if (data?.reason === "tabs") toast.error("الامتحان اتقفل لأنك خرجت من الصفحة 3 مرات، واتسلّم بالإجابات اللي كانت محفوظة.")
            else if (data?.reason === "timeout") toast.info("الوقت خلص، واتسلّم الامتحان تلقائياً بالإجابات المحفوظة.")
            onFinished({ score: r.score ?? 0, needs_grading: !!r.needs_grading, answers: answersRef.current, reason: data?.reason || "submit", maxed: r.maxed })
        },
        [lessonId, onFinished, phase],
    )

    const handle = useCallback(
        (r: { ok: boolean; status: number; data: any }) => {
            if (r.data?.takenOver) {
                setPhase("takenOver")
                return false
            }
            if (r.data?.finished) {
                finish(r.data)
                return false
            }
            if (r.data?.serverNow) offset.current = r.data.serverNow - Date.now()
            if (typeof r.data?.tabSwitches === "number") setTabSwitches(r.data.tabSwitches)
            return r.ok
        },
        [finish],
    )

    /** collect what changed since the last save */
    const takePatch = () => {
        const patch: Record<string, any> = {}
        dirty.current.forEach((qid) => (patch[qid] = answersRef.current[qid]))
        const t = typing.current
        typing.current = {}
        const sent = new Set(dirty.current)
        dirty.current = new Set()
        return { patch, t, sent }
    }
    const restore = (p: { patch: Record<string, any>; t: Record<string, { keys: number; blocked: number }>; sent: Set<string> }) => {
        p.sent.forEach((q) => dirty.current.add(q))
        for (const [q, v] of Object.entries(p.t)) {
            const cur = typing.current[q] || { keys: 0, blocked: 0 }
            typing.current[q] = { keys: cur.keys + v.keys, blocked: cur.blocked + v.blocked }
        }
    }

    const flush = useCallback(
        async (action: "save" | "submit" | "tab" = "save") => {
            if (!sid.current) return
            const p = takePatch()
            try {
                const r = await api(action, { answers: p.patch, typing: p.t, visited: [...visitedRef.current] })
                lastContact.current = Date.now()
                setOffline(false)
                if (!handle(r) && !r.data?.finished && !r.data?.takenOver) {
                    if (r.status >= 500) restore(p)
                    if (action === "submit") toast.error(r.data?.error || "التسليم فشل، حاول تاني")
                }
                return r
            } catch {
                restore(p)
                setOffline(true)
                if (action === "submit") toast.error("مفيش إنترنت. إجاباتك محفوظة وهتتسلّم أول ما النت يرجع، أو اضغط تسليم تاني.")
            }
        },
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [api, handle],
    )

    // ---------- entry: is there a running attempt? ----------
    useEffect(() => {
        let alive = true
        sid.current = sessionStorage.getItem(sidKey(lessonId))
        api("peek")
            .then((r) => {
                if (!alive) return
                if (r.data?.finished) return finish(r.data)
                if (r.data?.inProgress) {
                    offset.current = (r.data.serverNow || Date.now()) - Date.now()
                    setEndsAt(r.data.endsAt)
                    setPhase("resume")
                } else setPhase("intro")
            })
            .catch(() => alive && setPhase("intro"))
        return () => {
            alive = false
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [lessonId])

    const start = async (force = false) => {
        setStarting(true)
        try {
            const r = await api("start", { force })
            if (r.status === 409 && r.data?.busy) {
                setPhase("busy")
                return
            }
            if (r.data?.finished) return finish(r.data)
            if (!r.ok) {
                toast.error(r.data?.error || "مقدرناش نبدأ الامتحان")
                return
            }
            sid.current = r.data.sessionId
            sessionStorage.setItem(sidKey(lessonId), r.data.sessionId)
            offset.current = r.data.serverNow - Date.now()
            setEndsAt(r.data.endsAt)
            setAnswers(r.data.answers || {})
            const v = new Set<string>(r.data.visited || [])
            if (questions[0]) v.add(questions[0].id)
            setVisited(v)
            setTabSwitches(r.data.tabSwitches || 0)
            setCurrent(0)
            lastContact.current = Date.now()
            setPhase("running")
            setRulesOpen(false)
            if (r.data.resumed) toast.success("كمّلت من مكانك، وإجاباتك اللي فاتت موجودة.")
        } catch {
            toast.error("مفيش اتصال بالإنترنت")
        } finally {
            setStarting(false)
        }
    }

    // ---------- clock (server time) ----------
    useEffect(() => {
        if (phase !== "running" && phase !== "resume") return
        const tick = () => {
            const left = Math.max(0, Math.round((endsAt - (Date.now() + offset.current)) / 1000))
            setRemaining(left)
            if (left === 0 && phase === "running" && !finishing.current) {
                finishing.current = true
                setSubmitting(true)
                flush("submit").finally(() => {
                    finishing.current = false
                    setSubmitting(false)
                })
            }
        }
        tick()
        const i = setInterval(tick, 500)
        return () => clearInterval(i)
    }, [phase, endsAt, flush])

    // ---------- autosave + heartbeat ----------
    useEffect(() => {
        if (phase !== "running") return
        const i = setInterval(() => {
            if (finishing.current) return
            if (dirty.current.size || Object.keys(typing.current).length || Date.now() - lastContact.current > HEARTBEAT) flush("save")
        }, SAVE_EVERY)
        const online = () => flush("save")
        window.addEventListener("online", online)
        return () => {
            clearInterval(i)
            window.removeEventListener("online", online)
        }
    }, [phase, flush])

    // ---------- leaving the page ----------
    useEffect(() => {
        if (phase !== "running") return
        const left = () => {
            if (Date.now() - lastTab.current < 1500 || finishing.current) return
            lastTab.current = Date.now()
            flush("tab").then((r) => {
                const n = r?.data?.tabSwitches
                if (typeof n === "number" && n < 3) toast.warning(`تحذير: خرجت من صفحة الامتحان (${n} من 3). المرة الثالثة الامتحان هيتقفل ويتسلّم.`)
            })
        }
        const vis = () => document.hidden && left()
        document.addEventListener("visibilitychange", vis)
        window.addEventListener("blur", left)
        const unload = (e: BeforeUnloadEvent) => {
            e.preventDefault()
        }
        window.addEventListener("beforeunload", unload)
        return () => {
            document.removeEventListener("visibilitychange", vis)
            window.removeEventListener("blur", left)
            window.removeEventListener("beforeunload", unload)
        }
    }, [phase, flush])

    const go = (i: number) => {
        setCurrent(i)
        const q = questions[i]
        if (q && !visited.has(q.id)) setVisited(new Set(visited).add(q.id))
    }

    const setAnswer = (qid: string, val: any) => {
        dirty.current.add(qid)
        setAnswers((a) => ({ ...a, [qid]: val }))
    }

    const blockPaste = (qid: string) => {
        const t = typing.current[qid] || { keys: 0, blocked: 0 }
        typing.current[qid] = { ...t, blocked: t.blocked + 1 }
        setPasteWarn((n) => n + 1)
        toast.error(NO_PASTE)
    }

    const missing = questions.map((q, i) => ({ q, i })).filter(({ q }) => !answered(answers[q.id]))

    const askSubmit = () => {
        if (missing.length) setMissingOpen(true)
        else setConfirmOpen(true)
    }
    const doSubmit = async () => {
        setConfirmOpen(false)
        setSubmitting(true)
        finishing.current = true
        await flush("submit")
        finishing.current = false
        setSubmitting(false)
    }

    const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`

    // ================= screens =================
    if (phase === "loading" || phase === "done")
        return (
            <div className="flex justify-center p-16">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
        )

    if (phase === "takenOver")
        return (
            <Card className="max-w-lg mx-auto border-2 border-amber-300 text-center p-8 space-y-4" dir="rtl">
                <MonitorSmartphone className="h-12 w-12 mx-auto text-amber-600" />
                <h2 className="text-xl font-black">الامتحان اتفتح على جهاز تاني</h2>
                <p className="text-muted-foreground text-sm">مينفعش الامتحان يكون مفتوح على جهازين في نفس الوقت، فاتقفل هنا. إجاباتك كلها محفوظة وتقدر تكمّل من الجهاز التاني. الوقت لسه شغال.</p>
                <Button onClick={() => start(true)} disabled={starting} variant="outline">
                    كمّل على الجهاز ده بدل التاني
                </Button>
            </Card>
        )

    if (phase === "busy")
        return (
            <Card className="max-w-lg mx-auto border-2 border-amber-300 text-center p-8 space-y-4" dir="rtl">
                <MonitorSmartphone className="h-12 w-12 mx-auto text-amber-600" />
                <h2 className="text-xl font-black">الامتحان مفتوح دلوقتي على جهاز تاني</h2>
                <p className="text-muted-foreground text-sm">لو انت اللي فاتحه وعايز تكمّل من هنا، الجهاز التاني هيتقفل فوراً وإجاباتك هتفضل زي ما هي. الوقت مش بيقف.</p>
                <div className="flex gap-2 justify-center">
                    <Button onClick={() => start(true)} disabled={starting} className="bg-amber-600 hover:bg-amber-700">
                        {starting && <Loader2 className="h-4 w-4 animate-spin ml-2" />}
                        كمّل هنا واقفل الجهاز التاني
                    </Button>
                    <Button variant="outline" onClick={() => setPhase("intro")}>
                        رجوع
                    </Button>
                </div>
            </Card>
        )

    if (phase === "intro" || phase === "resume") {
        const resume = phase === "resume"
        return (
            <>
                <Card className="max-w-2xl mx-auto border-2 shadow-xl p-6 space-y-5" dir="rtl">
                    <div className="text-center space-y-1">
                        <h2 className="text-2xl font-black">{title}</h2>
                        {description && <p className="text-muted-foreground text-sm">{description}</p>}
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div className="bg-primary/5 p-4 rounded-xl flex items-center gap-3">
                            <Timer className="h-6 w-6 text-primary" />
                            <div>
                                <p className="text-[11px] font-bold text-muted-foreground">{resume ? "الوقت المتبقي" : "المدة"}</p>
                                <p className="font-bold">{resume ? fmt(remaining) : `${duration} دقيقة`}</p>
                            </div>
                        </div>
                        <div className="bg-primary/5 p-4 rounded-xl flex items-center gap-3">
                            <CheckCircle2 className="h-6 w-6 text-primary" />
                            <div>
                                <p className="text-[11px] font-bold text-muted-foreground">عدد الأسئلة</p>
                                <p className="font-bold">{questions.length} سؤال</p>
                            </div>
                        </div>
                    </div>
                    {resume ? (
                        <div className="rounded-xl bg-amber-50 border border-amber-300 p-4 text-sm text-amber-900 font-bold">انت بدأت الامتحان ده قبل كده والوقت لسه شغال. إجاباتك محفوظة، كمّل من مكانك.</div>
                    ) : null}
                    <Button className="w-full h-14 text-lg font-bold" onClick={() => (resume ? start(false) : setRulesOpen(true))} disabled={starting}>
                        {starting && <Loader2 className="h-5 w-5 animate-spin ml-2" />}
                        {resume ? "كمّل الامتحان" : "ابدأ الامتحان"}
                    </Button>
                </Card>

                <Dialog open={rulesOpen} onOpenChange={setRulesOpen}>
                    <DialogContent dir="rtl" className="max-h-[90vh] overflow-y-auto">
                        <DialogHeader>
                            <DialogTitle className="flex items-center gap-2">
                                <ShieldAlert className="h-5 w-5 text-red-600" /> قبل ما تبدأ: إرشادات الامتحان
                            </DialogTitle>
                            <DialogDescription>اقرا الإرشادات كويس، لأن الامتحان أول ما يبدأ الوقت مش هيقف.</DialogDescription>
                        </DialogHeader>
                        <ul className="space-y-2 text-sm leading-relaxed list-disc pr-5">
                            <li>
                                مدة الامتحان <b>{duration} دقيقة</b> وفيه <b>{questions.length} سؤال</b>. الوقت بيبدأ أول ما تدوس "ابدأ" ومش بيقف حتى لو قفلت الصفحة أو النت فصل.
                            </li>
                            <li>إجاباتك بتتحفظ أول بأول. لو حصل أي مشكلة افتح من نفس الجهاز أو من جهاز تاني وكمّل من مكانك.</li>
                            <li>الامتحان مينفعش يتفتح على جهازين في نفس الوقت.</li>
                            <li className="text-red-700 font-bold">الغش ممنوع. لو خرجت من صفحة الامتحان أو فتحت تاب تانية ليك 3 محاولات بس، وفي التالتة الامتحان هيتقفل ويتسلّم لوحده.</li>
                            <li className="text-red-700 font-bold">في الأسئلة المقالية النسخ واللصق ممنوع. لازم تكتب الإجابة بنفسك، وأي إجابة متلصقة بتتكشف وبتظهر للمدرس.</li>
                            <li>لما الوقت يخلص الامتحان بيتسلّم تلقائياً بالإجابات المحفوظة.</li>
                            <li>تقدر تتنقل بين الأسئلة من المربعات: رمادي = لسه متفتحش، أحمر = اتفتح ومتحلش، أزرق = اتحل.</li>
                        </ul>
                        <label className="flex items-center gap-2 font-bold text-sm cursor-pointer bg-muted/40 rounded-xl p-3">
                            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="h-4 w-4" />
                            قريت الإرشادات وموافق عليها
                        </label>
                        <DialogFooter className="gap-2">
                            <Button onClick={() => start(false)} disabled={!agree || starting}>
                                {starting && <Loader2 className="h-4 w-4 animate-spin ml-2" />}
                                ابدأ الامتحان الآن
                            </Button>
                            <Button variant="outline" onClick={() => setRulesOpen(false)}>
                                لسه
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            </>
        )
    }

    // ---------- running ----------
    const q = questions[current]
    const doneCount = questions.length - missing.length
    return (
        <div className="space-y-5 max-w-3xl mx-auto" dir="rtl">
            <div className="sticky top-0 z-20 bg-background/95 backdrop-blur py-3 border-b space-y-3">
                <div className="flex items-center justify-between gap-3">
                    <div className={`flex items-center gap-2 px-4 py-2 rounded-full font-mono font-bold text-lg border ${remaining < 60 ? "bg-red-50 text-red-600 border-red-200 animate-pulse" : "bg-primary/10 text-primary border-primary/20"}`}>
                        <Timer className="h-5 w-5" />
                        {fmt(remaining)}
                    </div>
                    <div className="text-xs font-bold text-muted-foreground text-center">
                        حليت {doneCount} من {questions.length}
                        {tabSwitches > 0 && <div className="text-red-600">خروج من الصفحة: {tabSwitches} من 3</div>}
                        {offline && (
                            <div className="text-amber-600 flex items-center gap-1 justify-center">
                                <WifiOff className="h-3 w-3" /> مفيش نت، إجاباتك هتتحفظ أول ما يرجع
                            </div>
                        )}
                    </div>
                    <Button variant="destructive" size="sm" onClick={askSubmit} disabled={submitting}>
                        {submitting && <Loader2 className="h-4 w-4 animate-spin ml-1" />}
                        إنهاء وتسليم
                    </Button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                    {questions.map((qq, i) => {
                        const isAns = answered(answers[qq.id])
                        const seen = visited.has(qq.id)
                        const color = isAns ? "bg-blue-600 text-white border-blue-600" : seen ? "bg-red-500 text-white border-red-500" : "bg-zinc-200 text-zinc-700 border-zinc-300 dark:bg-zinc-700 dark:text-zinc-100"
                        return (
                            <button key={qq.id} onClick={() => go(i)} className={`h-9 w-9 rounded-lg border-2 text-sm font-black transition ${color} ${i === current ? "ring-2 ring-offset-2 ring-primary scale-110" : ""}`}>
                                {i + 1}
                            </button>
                        )
                    })}
                </div>
                <div className="flex gap-3 text-[11px] font-bold text-muted-foreground">
                    <span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-zinc-300 inline-block" /> لسه متفتحش</span>
                    <span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-red-500 inline-block" /> اتفتح ومتحلش</span>
                    <span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-blue-600 inline-block" /> اتحل</span>
                </div>
            </div>

            <Card className="border-2 shadow-lg min-h-[380px] flex flex-col">
                <CardContent className="p-6 md:p-8 flex-1 space-y-6">
                    <div className="space-y-4 select-none" onCopy={(e) => e.preventDefault()} onCut={(e) => e.preventDefault()} onContextMenu={(e) => e.preventDefault()} onDragStart={(e) => e.preventDefault()}>
                        <div className="text-xs font-bold text-muted-foreground">
                            سؤال {current + 1} من {questions.length} {q.type === "essay" ? "(مقالي)" : ""} {q.points ? `• ${q.points} درجة` : ""}
                        </div>
                        {(q.imageUrl || q.image_url) && (
                            <div className="w-full border rounded-2xl overflow-hidden bg-muted/30 flex items-center justify-center">
                                <img
                                    src={`/api/storage/sign?url=${encodeURIComponent(q.imageUrl || q.image_url || "")}&courseId=${encodeURIComponent(courseId)}`}
                                    className="w-full max-h-[420px] object-contain pointer-events-none"
                                    alt="صورة السؤال"
                                    draggable={false}
                                />
                            </div>
                        )}
                        <h2 className={`text-xl font-bold leading-relaxed ${!q.text ? "text-muted-foreground text-sm" : ""}`}>{q.text || "انظر للصورة المرفقة للإجابة على السؤال"}</h2>
                    </div>

                    {q.type === "essay" ? (
                        <EssayBox key={q.id} value={answers[q.id] || ""} onChange={(v) => setAnswer(q.id, v)} onBlocked={() => blockPaste(q.id)} onTyped={(n) => {
                            const t = typing.current[q.id] || { keys: 0, blocked: 0 }
                            typing.current[q.id] = { ...t, keys: t.keys + n }
                        }} flash={pasteWarn} />
                    ) : (
                        <div className="space-y-3">
                            {q.options.map((opt, idx) => (
                                <button
                                    key={idx}
                                    onClick={() => setAnswer(q.id, idx)}
                                    className={`w-full text-right flex items-center gap-3 border-2 rounded-xl p-4 transition font-bold select-none ${answers[q.id] === idx ? "border-primary bg-primary/5" : "border-transparent bg-zinc-50 dark:bg-zinc-900 hover:bg-muted"}`}
                                    onCopy={(e) => e.preventDefault()}
                                >
                                    <span className={`h-6 w-6 rounded-full border-2 flex items-center justify-center text-xs shrink-0 ${answers[q.id] === idx ? "border-primary bg-primary text-white" : "border-muted-foreground/40"}`}>{idx + 1}</span>
                                    <span className="flex-1 leading-relaxed">{opt}</span>
                                </button>
                            ))}
                        </div>
                    )}
                </CardContent>
                <CardFooter className="flex justify-between p-5 bg-muted/20 border-t">
                    <Button variant="outline" disabled={current === 0} onClick={() => go(current - 1)} className="gap-2">
                        <ArrowRight className="h-4 w-4" /> السابق
                    </Button>
                    {current === questions.length - 1 ? (
                        <Button onClick={askSubmit} disabled={submitting} className="gap-2 px-8">
                            <CheckCircle2 className="h-4 w-4" /> تسليم الإجابات
                        </Button>
                    ) : (
                        <Button onClick={() => go(current + 1)} className="gap-2">
                            التالي <ArrowLeft className="h-4 w-4" />
                        </Button>
                    )}
                </CardFooter>
            </Card>

            <Dialog open={missingOpen} onOpenChange={setMissingOpen}>
                <DialogContent dir="rtl">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <AlertCircle className="h-5 w-5 text-red-600" /> لسه فيه {missing.length} {missing.length === 1 ? "سؤال" : "أسئلة"} مجاوبتهاش
                        </DialogTitle>
                        <DialogDescription>دوس على رقم السؤال علشان تروحله وتحله.</DialogDescription>
                    </DialogHeader>
                    <div className="flex flex-wrap gap-2">
                        {missing.map(({ i }) => (
                            <button
                                key={i}
                                onClick={() => {
                                    go(i)
                                    setMissingOpen(false)
                                }}
                                className="h-11 min-w-11 px-3 rounded-xl bg-red-500 hover:bg-red-600 text-white font-black"
                            >
                                سؤال {i + 1}
                            </button>
                        ))}
                    </div>
                    <DialogFooter className="gap-2">
                        <Button
                            onClick={() => {
                                go(missing[0].i)
                                setMissingOpen(false)
                            }}
                        >
                            روح لأول سؤال ناقص
                        </Button>
                        <Button
                            variant="outline"
                            onClick={() => {
                                setMissingOpen(false)
                                setConfirmOpen(true)
                            }}
                        >
                            سلّم بالناقص
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
                <DialogContent dir="rtl">
                    <DialogHeader>
                        <DialogTitle>متأكد إنك عايز تسلّم الامتحان؟</DialogTitle>
                        <DialogDescription>
                            {missing.length ? `لسه فيه ${missing.length} سؤال مش متحل. ` : "جاوبت على كل الأسئلة. "}
                            بعد التسليم مش هتقدر تعدّل إجاباتك.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter className="gap-2">
                        <Button onClick={doSubmit} disabled={submitting} className="bg-emerald-600 hover:bg-emerald-700">
                            {submitting && <Loader2 className="h-4 w-4 animate-spin ml-2" />}
                            سلّم الامتحان
                        </Button>
                        <Button variant="outline" onClick={() => setConfirmOpen(false)}>
                            لا ثواني
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    )
}

/** Essay answer box: typing only. Paste, drop, autofill-style injections and big programmatic jumps are refused. */
function EssayBox({ value, onChange, onBlocked, onTyped, flash }: { value: string; onChange: (v: string) => void; onBlocked: () => void; onTyped: (n: number) => void; flash: number }) {
    const ref = useRef<HTMLTextAreaElement>(null)
    const cbs = useRef({ onBlocked, onTyped })
    cbs.current = { onBlocked, onTyped }
    const [shake, setShake] = useState(false)

    useEffect(() => {
        if (!flash) return
        setShake(true)
        const t = setTimeout(() => setShake(false), 600)
        return () => clearTimeout(t)
    }, [flash])

    useEffect(() => {
        const el = ref.current
        if (!el) return
        const before = (e: InputEvent) => {
            const t = e.inputType || ""
            if (t === "insertFromPaste" || t === "insertFromPasteAsQuotation" || t === "insertFromDrop" || t === "insertFromYank" || t === "insertLink") {
                e.preventDefault()
                cbs.current.onBlocked()
                return
            }
            if (t === "insertText" || t === "insertCompositionText" || t === "insertLineBreak" || t === "insertParagraph" || t === "insertReplacementText") {
                cbs.current.onTyped(Math.max(1, Math.min(MAX_INPUT_JUMP, e.data?.length ?? 1)))
            }
        }
        const stop = (e: Event) => {
            e.preventDefault()
            cbs.current.onBlocked()
        }
        el.addEventListener("beforeinput", before as EventListener)
        el.addEventListener("paste", stop)
        el.addEventListener("drop", stop)
        return () => {
            el.removeEventListener("beforeinput", before as EventListener)
            el.removeEventListener("paste", stop)
            el.removeEventListener("drop", stop)
        }
    }, [])

    return (
        <div className="space-y-2">
            <div className={`flex items-center gap-2 rounded-xl border-2 px-3 py-2 text-sm font-black transition ${shake ? "bg-red-600 text-white border-red-700 scale-[1.02]" : "bg-red-50 text-red-700 border-red-200"}`}>
                <ShieldAlert className="h-4 w-4 shrink-0" />
                {NO_PASTE}
            </div>
            <label className="font-bold flex items-center gap-2 text-sm">
                <FileText className="h-4 w-4 text-primary" /> اكتب إجابتك:
            </label>
            <textarea
                ref={ref}
                value={value}
                onChange={(e) => {
                    const v = e.target.value
                    // one input event adding a big chunk is never human typing (paste, script, autofill)
                    if (v.length - value.length > MAX_INPUT_JUMP) {
                        cbs.current.onBlocked()
                        return
                    }
                    onChange(v)
                }}
                onCopy={(e) => e.preventDefault()}
                onCut={(e) => e.preventDefault()}
                onContextMenu={(e) => e.preventDefault()}
                onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && ["v", "V", "ر"].includes(e.key)) {
                        e.preventDefault()
                        cbs.current.onBlocked()
                    }
                    if (e.shiftKey && e.key === "Insert") {
                        e.preventDefault()
                        cbs.current.onBlocked()
                    }
                }}
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                data-gramm="false"
                placeholder="اكتب إجابتك بنفسك هنا..."
                className="w-full min-h-[200px] text-lg leading-relaxed border-2 focus:border-primary outline-none transition p-4 rounded-xl bg-background"
            />
            <div className="text-[11px] text-muted-foreground">{value.length} حرف</div>
        </div>
    )
}
