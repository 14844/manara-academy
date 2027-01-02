"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { AlertCircle, CheckCircle2, FileText, Loader2, Timer, ArrowLeft, ArrowRight, ShieldAlert, WifiOff, MonitorSmartphone, Camera } from "lucide-react"
import { PhotoEditor } from "@/components/math/photo-editor"
import { PhotoStrip } from "@/components/math/answer-view"
import { MAX_PHOTOS_PER_QUESTION, photoAllowed } from "@/lib/exam-photos"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardFooter } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { MathText } from "@/components/math/math-text"
import { RichEditor, type TextBoxProps } from "@/components/math/rich-editor"
import { plainText, richFilled } from "@/lib/rich-text"
import { holdExamTab, tellExam } from "@/lib/exam-tab"

type Q = { id: string; text: string; imageUrl?: string; image_url?: string; options: string[]; type?: "mcq" | "essay"; points?: number; photo?: boolean }
export type FinishInfo = { score: number; needs_grading: boolean; answers: Record<string, any>; reason: string; maxed?: boolean }

type Props = {
    courseId: string
    lessonId: string
    title: string
    description?: string
    duration: string
    questionCount: number
    type: "exam" | "assignment"
    onFinished: (info: FinishInfo) => void
}

const NO_PASTE = "ممنوع اللصق هنا - يجب كتابة الإجابة بنفسك"
type Typing = Record<string, { keys: number; blocked: number; script: number }>
const NO_TYPING = { keys: 0, blocked: 0, script: 0 }
const SAVE_EVERY = 2500
const HEARTBEAT = 15000
const MAX_INPUT_JUMP = 25 // one input event can't add more than this when a human types

const sidKey = (lessonId: string) => `exam_sid_${lessonId}`
const answered = (v: unknown) => (typeof v === "string" ? richFilled(v) : v !== undefined && v !== null)

export function ExamRunner({ courseId, lessonId, title, description, duration, questionCount, type, onFinished }: Props) {
    // handed out by the server when the exam starts, never before
    const [questions, setQuestions] = useState<Q[]>([])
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
    const [images, setImages] = useState<Record<string, string[]>>({})
    /** while the camera / file picker is open, leaving the page isn't counted against the student */
    const pickingUntil = useRef(0)

    const sid = useRef<string | null>(null)
    const offset = useRef(0)
    const dirty = useRef<Set<string>>(new Set())
    const typing = useRef<Typing>({})
    const devtools = useRef(0)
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
            tellExam(null)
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
        const tools = devtools.current
        devtools.current = 0
        return { patch, t, sent, tools }
    }
    const restore = (p: { patch: Record<string, any>; t: Typing; sent: Set<string>; tools: number }) => {
        devtools.current += p.tools
        p.sent.forEach((q) => dirty.current.add(q))
        for (const [q, v] of Object.entries(p.t)) {
            const cur = typing.current[q] || NO_TYPING
            typing.current[q] = { keys: cur.keys + v.keys, blocked: cur.blocked + v.blocked, script: cur.script + v.script }
        }
    }

    const flush = useCallback(
        async (action: "save" | "submit" | "tab" = "save") => {
            if (!sid.current) return
            const p = takePatch()
            try {
                const r = await api(action, { answers: p.patch, typing: p.t, devtools: p.tools, visited: [...visitedRef.current] })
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
            setImages(r.data.images || {})
            const v = new Set<string>(r.data.visited || [])
            const qs: Q[] = r.data.questions || []
            setQuestions(qs)
            if (qs[0]) v.add(qs[0].id)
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

    // ---------- the only open page: other tabs and the other lessons close until it is handed in ----------
    useEffect(() => {
        if (phase !== "running" || type !== "exam") return
        tellExam({ courseId, lessonId: String(lessonId), title })
        return holdExamTab()
    }, [phase, type, courseId, lessonId, title])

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
            if (dirty.current.size || devtools.current || Object.keys(typing.current).length || Date.now() - lastContact.current > HEARTBEAT) flush("save")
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
            if (Date.now() - lastTab.current < 1500 || finishing.current || Date.now() < pickingUntil.current) return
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
        // F12, Ctrl+Shift+I/J/C, Ctrl+U: by key position, so it works on an Arabic keyboard too
        const tools = (e: KeyboardEvent) => {
            const mod = e.ctrlKey || e.metaKey
            if (!(e.key === "F12" || (mod && (e.shiftKey || e.altKey) && ["KeyI", "KeyJ", "KeyC"].includes(e.code)) || (mod && e.code === "KeyU"))) return
            e.preventDefault()
            if (e.repeat || !e.isTrusted) return
            devtools.current += 1
            toast.error("أدوات المطور ممنوعة في الامتحان، والمحاولة اتسجلت")
        }
        window.addEventListener("keydown", tools, { capture: true })
        return () => {
            window.removeEventListener("keydown", tools, { capture: true })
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

    const blockPaste = (qid: string, script = false) => {
        const t = typing.current[qid] || NO_TYPING
        typing.current[qid] = script ? { ...t, script: t.script + 1 } : { ...t, blocked: t.blocked + 1 }
        setPasteWarn((n) => n + 1)
        toast.error(script ? "الكتابة بكود ممنوعة، والمحاولة اتسجلت" : NO_PASTE)
    }

    const missing = questions.map((q, i) => ({ q, i })).filter(({ q }) => !answered(answers[q.id]) && !images[q.id]?.length)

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
                                <p className="font-bold">{questionCount} سؤال</p>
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
                        <div className="grid grid-cols-2 gap-2">
                            <div className="rounded-xl bg-primary/10 p-3 text-center">
                                <div className="text-[11px] font-bold text-muted-foreground">المدة</div>
                                <div className="font-black text-primary">{duration} دقيقة</div>
                            </div>
                            <div className="rounded-xl bg-primary/10 p-3 text-center">
                                <div className="text-[11px] font-bold text-muted-foreground">الأسئلة</div>
                                <div className="font-black text-primary">{questionCount} سؤال</div>
                            </div>
                        </div>
                        <div className="space-y-2">
                            {[
                                { icon: Timer, tone: "bg-muted/50", text: "الوقت بيبدأ أول ما تدوس ابدأ، ومش بيقف حتى لو قفلت الصفحة أو النت فصل." },
                                { icon: CheckCircle2, tone: "bg-muted/50", text: "إجاباتك بتتحفظ أول بأول. لو حصلت مشكلة افتح تاني وكمّل من مكانك." },
                                { icon: MonitorSmartphone, tone: "bg-muted/50", text: "الامتحان مينفعش يتفتح على جهازين في نفس الوقت." },
                                ...(type === "exam" ? [{ icon: ShieldAlert, tone: "bg-rose-500/10 text-rose-700 dark:text-rose-300", text: "المحاضرات والملفات بتتقفل طول ما الامتحان شغال، في أي صفحة أو جهاز، وبتفتح تاني أول ما تسلّم." }] : []),
                                { icon: ShieldAlert, tone: "bg-rose-500/10 text-rose-700 dark:text-rose-300", text: "لو خرجت من صفحة الامتحان 3 مرات، الامتحان هيتقفل ويتسلّم لوحده." },
                                { icon: FileText, tone: "bg-rose-500/10 text-rose-700 dark:text-rose-300", text: "في الأسئلة المقالية اللصق ممنوع. اكتب بنفسك، وأي محاولة لصق أو تعديل في كود الصفحة بتظهر للمدرس." },
                                { icon: Timer, tone: "bg-muted/50", text: "لما الوقت يخلص، الامتحان بيتسلّم تلقائياً بالإجابات المحفوظة." },
                            ].map((r, i) => (
                                <div key={i} className={`flex items-start gap-3 rounded-xl p-3 text-sm leading-relaxed ${r.tone}`}>
                                    <r.icon className="h-4 w-4 mt-0.5 shrink-0" />
                                    <span className="font-medium">{r.text}</span>
                                </div>
                            ))}
                        </div>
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
            <div className="sticky top-2 z-20 rounded-2xl border bg-card/95 backdrop-blur shadow-sm p-4 space-y-4">
                <div className="flex items-center justify-between gap-3">
                    <div className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl font-mono font-black text-lg tabular-nums ${remaining < 60 ? "bg-rose-500/15 text-rose-600 dark:text-rose-300 animate-pulse" : remaining < 300 ? "bg-amber-500/15 text-amber-700 dark:text-amber-300" : "bg-primary/10 text-primary"}`}>
                        <Timer className="h-4 w-4" />
                        {fmt(remaining)}
                    </div>
                    <div className="flex-1 max-w-56 space-y-1">
                        <div className="text-xs font-bold text-muted-foreground text-center">
                            حليت <span className="text-foreground">{doneCount}</span> من {questions.length}
                        </div>
                        <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                            <div className="h-full bg-blue-500 transition-all" style={{ width: `${(doneCount / Math.max(1, questions.length)) * 100}%` }} />
                        </div>
                    </div>
                    <Button size="sm" onClick={askSubmit} disabled={submitting} className="bg-rose-500/15 text-rose-600 hover:bg-rose-500/25 dark:text-rose-300 shadow-none">
                        {submitting && <Loader2 className="h-4 w-4 animate-spin ml-1" />}
                        إنهاء وتسليم
                    </Button>
                </div>

                {(tabSwitches > 0 || offline) && (
                    <div className="flex flex-wrap gap-2 justify-center">
                        {tabSwitches > 0 && (
                            <span className="text-[11px] font-bold rounded-full px-3 py-1 bg-rose-500/15 text-rose-600 dark:text-rose-300">⚠ خرجت من الصفحة {tabSwitches} من 3</span>
                        )}
                        {offline && (
                            <span className="text-[11px] font-bold rounded-full px-3 py-1 bg-amber-500/15 text-amber-700 dark:text-amber-300 flex items-center gap-1">
                                <WifiOff className="h-3 w-3" /> مفيش نت، إجاباتك هتتحفظ أول ما يرجع
                            </span>
                        )}
                    </div>
                )}

                <div className="flex flex-wrap gap-2">
                    {questions.map((qq, i) => {
                        const isAns = answered(answers[qq.id]) || !!images[qq.id]?.length
                        const seen = visited.has(qq.id)
                        const color = isAns ? "bg-blue-500 text-white" : seen ? "bg-rose-500/15 text-rose-600 dark:text-rose-300" : "bg-muted text-muted-foreground"
                        return (
                            <button
                                key={qq.id}
                                onClick={() => go(i)}
                                aria-label={`سؤال ${i + 1}`}
                                className={`h-9 w-9 rounded-xl text-sm font-black transition hover:brightness-110 ${color} ${i === current ? "outline-2 outline-offset-2 outline-primary" : ""}`}
                            >
                                {i + 1}
                            </button>
                        )
                    })}
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-bold text-muted-foreground">
                    <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-muted-foreground/40" /> لسه متفتحش</span>
                    <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-rose-500" /> اتفتح ومتحلش</span>
                    <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-blue-500" /> اتحل</span>
                    <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full outline-2 outline-primary" /> السؤال الحالي</span>
                </div>
            </div>

            <Card className="border-2 shadow-lg min-h-[380px] flex flex-col">
                <CardContent className="p-6 md:p-8 flex-1 space-y-6">
                    <div className="space-y-4 select-none" onCopy={(e) => e.preventDefault()} onCut={(e) => e.preventDefault()} onContextMenu={(e) => e.preventDefault()} onDragStart={(e) => e.preventDefault()}>
                        <div className="text-xs font-bold text-muted-foreground">
                            سؤال {current + 1} من {questions.length} {q.type === "essay" ? "(مقالي)" : ""} {q.points ? `• ${q.points} درجة` : ""}
                        </div>
                        {(q.imageUrl || q.image_url) && <QuestionImage key={q.id} src={`/api/storage/sign?url=${encodeURIComponent(q.imageUrl || q.image_url || "")}&courseId=${encodeURIComponent(courseId)}`} />}
                        <h2 className={`text-xl font-bold leading-relaxed ${!q.text ? "text-muted-foreground text-sm" : ""}`}>{q.text ? <MathText text={q.text} /> : "انظر للصورة المرفقة للإجابة على السؤال"}</h2>
                    </div>

                    {q.type === "essay" ? (
                        <EssayBox key={q.id} value={answers[q.id] || ""} onChange={(v) => setAnswer(q.id, v)} onBlocked={() => blockPaste(q.id)} onScript={() => blockPaste(q.id, true)} onTyped={(n) => {
                            const t = typing.current[q.id] || NO_TYPING
                            typing.current[q.id] = { ...t, keys: t.keys + n }
                        }} flash={pasteWarn} extra={photoAllowed(q, type) ? (
                            <PhotoAnswer
                                key={`p_${q.id}`}
                                courseId={courseId}
                                lessonId={lessonId}
                                questionId={q.id}
                                sessionId={sid.current}
                                images={images[q.id] || []}
                                onImages={(list) => setImages((m) => ({ ...m, [q.id]: list }))}
                                onPicking={(ms) => (pickingUntil.current = Date.now() + ms)}
                            />
                        ) : undefined} />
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
                                    <span className="flex-1 leading-relaxed"><MathText text={opt} /></span>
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

function QuestionImage({ src }: { src: string }) {
    const [state, setState] = useState<"loading" | "ok" | "error">("loading")
    return (
        <div className="relative w-full rounded-2xl overflow-hidden bg-muted/30 flex items-center justify-center min-h-24">
            {state === "loading" && <Loader2 className="h-6 w-6 animate-spin text-muted-foreground absolute" />}
            {state === "error" ? (
                <div className="p-6 text-sm text-muted-foreground font-bold text-center">الصورة مش راضية تفتح. اعمل تحديث للصفحة، ولو فضلت كده بلّغ المستر.</div>
            ) : (
                <img
                    src={src}
                    onLoad={() => setState("ok")}
                    onError={() => setState("error")}
                    className={`w-full max-h-[460px] object-contain pointer-events-none transition-opacity ${state === "ok" ? "opacity-100" : "opacity-0"}`}
                    alt=""
                    draggable={false}
                />
            )}
        </div>
    )
}

/** Essay answer: typed text + equations (one string). Paste, drop and injected text are refused everywhere, the equation popup included. */
function EssayBox({ value, onChange, onBlocked, onScript, onTyped, flash, extra }: { value: string; onChange: (v: string) => void; onBlocked: () => void; onScript: () => void; onTyped: (n: number) => void; flash: number; extra?: React.ReactNode }) {
    const [shake, setShake] = useState(false)
    useEffect(() => {
        if (!flash) return
        setShake(true)
        const t = setTimeout(() => setShake(false), 600)
        return () => clearTimeout(t)
    }, [flash])

    return (
        <div className="space-y-2.5">
            <div className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs sm:text-sm font-bold transition ${shake ? "bg-red-600 text-white scale-[1.02]" : "bg-red-500/10 text-red-700 dark:text-red-300"}`}>
                <ShieldAlert className="h-4 w-4 shrink-0" />
                {NO_PASTE}
            </div>
            <label className="font-bold flex items-center gap-2 text-sm">
                <FileText className="h-4 w-4 text-primary" /> اكتب إجابتك:
            </label>
            <RichEditor
                value={value}
                onChange={onChange}
                placeholder="اكتب إجابتك بنفسك هنا..."
                protect={onBlocked}
                extra={extra}
                renderText={(p) => <GuardedTextarea {...p} onBlocked={onBlocked} onScript={onScript} onTyped={onTyped} />}
            />
            <div className="text-[11px] text-muted-foreground">{plainText(value).trim().length} حرف</div>
        </div>
    )
}

function GuardedTextarea({ value, onChange, placeholder, first, onBlocked, onScript, onTyped }: TextBoxProps & { onBlocked: () => void; onScript: () => void; onTyped: (n: number) => void }) {
    const ref = useRef<HTMLTextAreaElement>(null)
    const cbs = useRef({ onBlocked, onTyped })
    cbs.current = { onBlocked, onTyped }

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
        <textarea
            ref={ref}
            value={value}
            onChange={(e) => {
                const v = e.target.value
                // an event the browser didn't make itself comes from code run in the page, never from a keyboard
                if (!e.nativeEvent.isTrusted) {
                    onScript()
                    return
                }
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
            placeholder={placeholder}
            rows={first ? 5 : 1}
            className={`w-full field-sizing-content text-lg leading-relaxed border-2 focus:border-primary outline-none transition px-4 py-3 rounded-xl bg-background resize-none ${first ? "min-h-[160px]" : "min-h-12"}`}
        />
    )
}
/** "Photo of my answer": pick / take a photo → crop & write on it → it uploads straight into the running exam. */
function PhotoAnswer({ courseId, lessonId, questionId, sessionId, images, onImages, onPicking }: { courseId: string; lessonId: string; questionId: string; sessionId: string | null; images: string[]; onImages: (l: string[]) => void; onPicking: (ms: number) => void }) {
    const input = useRef<HTMLInputElement>(null)
    const [file, setFile] = useState<File | null>(null)
    const [busy, setBusy] = useState(false)
    const left = MAX_PHOTOS_PER_QUESTION - images.length

    useEffect(() => {
        const el = input.current
        if (!el) return
        const done = () => onPicking(1500)
        el.addEventListener("cancel", done)
        return () => el.removeEventListener("cancel", done)
    }, [onPicking])

    const upload = async (b: Blob) => {
        setBusy(true)
        try {
            const res = await fetch("/api/courses/exams/answer-image", {
                method: "POST",
                headers: { "Content-Type": "application/octet-stream", "x-course-id": courseId, "x-lesson-id": lessonId, "x-question-id": questionId, "x-session-id": sessionId || "" },
                body: b,
            })
            const d = await res.json().catch(() => ({}))
            if (!res.ok) throw new Error(d.error || "الصورة مترفعتش")
            onImages(d.images || [])
            setFile(null)
            toast.success("الصورة اترفعت واتحفظت مع إجابتك")
        } catch (e: any) {
            toast.error(e.message || "الصورة مترفعتش، جرّب تاني")
        } finally {
            setBusy(false)
        }
    }

    const remove = async (path: string) => {
        if (!confirm("تشيل الصورة دي؟")) return
        const res = await fetch("/api/courses/exams/answer-image", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ courseId, lessonId, questionId, sessionId, path }) })
        const d = await res.json().catch(() => ({}))
        if (res.ok) onImages(d.images || [])
        else toast.error(d.error || "مقدرناش نشيلها")
    }

    return (
        <>
            <button
                type="button"
                disabled={left <= 0}
                onClick={() => {
                    onPicking(3 * 60_000)
                    input.current?.click()
                }}
                className="h-10 rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/15 px-4 text-sm font-bold flex items-center gap-2 transition disabled:opacity-50"
            >
                <Camera className="h-4 w-4" /> صوّر إجابتك
                <span className="rounded-full bg-emerald-500/15 px-1.5 text-[11px]">
                    {images.length}/{MAX_PHOTOS_PER_QUESTION}
                </span>
            </button>
            <input
                ref={input}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/heic,image/heif"
                className="hidden"
                onChange={(e) => {
                    onPicking(1500)
                    const f = e.target.files?.[0]
                    e.target.value = ""
                    if (f) setFile(f)
                }}
            />
            {images.length > 0 && (
                <div className="basis-full">
                    <PhotoStrip paths={images} onRemove={remove} />
                </div>
            )}
            <PhotoEditor file={file} busy={busy} onClose={() => setFile(null)} onDone={upload} />
        </>
    )
}