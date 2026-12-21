"use client"

import { useState } from "react"
import { Plus, Trash2, Copy, ChevronUp, ChevronDown, Check, X, ClipboardPaste, AlertTriangle, ListChecks, PenLine, Camera } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { FileUploader } from "@/components/file-uploader"
import { toast } from "sonner"
import { RichEditor } from "@/components/math/rich-editor"
import { importLatex, richFilled } from "@/lib/rich-text"
import { photoAllowed } from "@/lib/exam-photos"

interface Question {
    id: string
    text: string
    imageUrl?: string
    options: string[]
    correctAnswer: number
    points?: number
    type?: "mcq" | "essay"
    /** essay: can the student answer with a photo? unset = default for the lesson kind */
    photo?: boolean
}

interface QuestionBuilderProps {
    questions: Question[]
    onChange: (questions: Question[]) => void
    kind?: "exam" | "assignment"
}

const MIN_OPTS = 2
const MAX_OPTS = 6
const newId = () => Math.random().toString(36).slice(2, 11)
const blank = (type: "mcq" | "essay"): Question => ({ id: newId(), text: "", options: type === "mcq" ? ["", "", "", ""] : [], correctAnswer: 0, points: 1, type })

/** What a question still needs before a student can answer it fairly. */
function problems(q: Question): string[] {
    const out: string[] = []
    if (!richFilled(q.text) && !q.imageUrl) out.push("اكتب السؤال أو ارفع صورة")
    if ((q.type || "mcq") === "mcq") {
        const filled = q.options.filter((o) => richFilled(o)).length
        if (filled < MIN_OPTS) out.push("محتاج خيارين على الأقل")
        if (!richFilled(q.options[q.correctAnswer])) out.push("حدد الإجابة الصح")
    }
    return out
}

/**
 * Paste many questions at once. Blocks separated by an empty line:
 *   first line = the question, next lines = options, mark the right one with * (before or after).
 *   A block with no options becomes an essay question.
 */
function parseBulk(raw: string): Question[] {
    const marker = /^\s*(?:[-•*]|\(?[0-9٠-٩]+[).\-]|\(?[a-zA-Zأ-ي][).\-])\s+/
    return raw
        .replace(/\r/g, "")
        .split(/\n\s*\n/)
        .map((b) => b.split("\n").map((l) => l.trim()).filter(Boolean))
        .filter((lines) => lines.length)
        .map((lines) => {
            const [first, ...rest] = lines
            const text = importLatex(first.replace(/^\s*(?:س|سؤال)?\s*[0-9٠-٩]+\s*[).:\-]\s*/, "").trim())
            if (!rest.length) return { ...blank("essay"), text }
            let correct = 0
            const options = rest.slice(0, MAX_OPTS).map((l, i) => {
                let o = l
                if (/^\*|\*$/.test(o)) {
                    correct = i
                    o = o.replace(/^\*\s*|\s*\*$/g, "")
                }
                return importLatex(o.replace(marker, "").trim())
            })
            while (options.length < MIN_OPTS) options.push("")
            return { ...blank("mcq"), text, options, correctAnswer: correct }
        })
}

export function QuestionBuilder({ questions, onChange, kind = "exam" }: QuestionBuilderProps) {
    const [bulkOpen, setBulkOpen] = useState(false)
    const [bulk, setBulk] = useState("")

    const update = (idx: number, patch: Partial<Question>) => onChange(questions.map((q, i) => (i === idx ? { ...q, ...patch } : q)))
    const add = (type: "mcq" | "essay") => onChange([...questions, blank(type)])
    const remove = (idx: number) => onChange(questions.filter((_, i) => i !== idx))
    const duplicate = (idx: number) => onChange([...questions.slice(0, idx + 1), { ...questions[idx], id: newId(), options: [...questions[idx].options] }, ...questions.slice(idx + 1)])
    const move = (idx: number, dir: -1 | 1) => {
        const j = idx + dir
        if (j < 0 || j >= questions.length) return
        const next = [...questions]
        ;[next[idx], next[j]] = [next[j], next[idx]]
        onChange(next)
    }
    const setType = (idx: number, type: "mcq" | "essay") => {
        const q = questions[idx]
        update(idx, { type, options: type === "mcq" && q.options.length < MIN_OPTS ? ["", "", "", ""] : q.options })
    }
    const setOption = (idx: number, o: number, val: string) => update(idx, { options: questions[idx].options.map((x, i) => (i === o ? val : x)) })
    const addOption = (idx: number) => update(idx, { options: [...questions[idx].options, ""] })
    const removeOption = (idx: number, o: number) => {
        const q = questions[idx]
        const c = q.correctAnswer
        update(idx, { options: q.options.filter((_, i) => i !== o), correctAnswer: o === c ? 0 : o < c ? c - 1 : c })
    }

    const importBulk = () => {
        const parsed = parseBulk(bulk)
        if (!parsed.length) return toast.error("مفيش أسئلة اتفهمت من النص")
        onChange([...questions, ...parsed])
        toast.success(`اتضاف ${parsed.length} سؤال. راجع الإجابة الصح في كل سؤال.`)
        setBulk("")
        setBulkOpen(false)
    }

    const totalPoints = questions.reduce((s, q) => s + (Number(q.points) || 0), 0)
    const needFix = questions.filter((q) => problems(q).length).length

    return (
        <div className="space-y-5 font-arabic" dir="rtl">
            {/* summary */}
            <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-primary/10 text-primary text-xs font-bold px-3 py-1">{questions.length} سؤال</span>
                <span className="rounded-full bg-muted text-xs font-bold px-3 py-1">مجموع الدرجات {totalPoints}</span>
                {needFix > 0 ? (
                    <span className="rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs font-bold px-3 py-1">{needFix} محتاج مراجعة</span>
                ) : (
                    questions.length > 0 && <span className="rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-bold px-3 py-1">كله جاهز ✓</span>
                )}
                <Button variant="ghost" size="sm" className="ms-auto gap-1.5 text-primary" onClick={() => setBulkOpen((v) => !v)}>
                    <ClipboardPaste className="h-4 w-4" /> الصق أسئلة كتير مرة واحدة
                </Button>
            </div>

            {bulkOpen && (
                <div className="rounded-2xl bg-primary/5 p-4 space-y-3">
                    <div className="text-xs text-muted-foreground leading-relaxed">
                        كل سؤال في سطر، وتحته الخيارات كل خيار في سطر، وحط <b className="text-foreground">*</b> جنب الإجابة الصح. سيب سطر فاضي بين كل سؤال والتاني. السؤال اللي ملهوش خيارات هيبقى مقالي.
                    </div>
                    <Textarea
                        value={bulk}
                        onChange={(e) => setBulk(e.target.value)}
                        dir="rtl"
                        className="min-h-40 font-mono text-sm bg-background"
                        placeholder={"1- عاصمة مصر هي؟\nأ) الإسكندرية\nب) القاهرة *\nج) أسوان\n\n2- اشرح دورة الماء في الطبيعة"}
                    />
                    <div className="flex gap-2">
                        <Button size="sm" onClick={importBulk} disabled={!bulk.trim()}>
                            ضيف الأسئلة
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setBulkOpen(false)}>
                            إلغاء
                        </Button>
                    </div>
                </div>
            )}

            {questions.map((q, idx) => {
                const type = q.type || "mcq"
                const issues = problems(q)
                return (
                    <div key={q.id} className="rounded-2xl border bg-card p-4 md:p-5 space-y-4">
                        {/* header */}
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="h-7 min-w-7 px-2 rounded-lg bg-primary text-primary-foreground text-sm font-black flex items-center justify-center">{idx + 1}</span>
                            <div className="flex rounded-xl bg-muted p-1 text-xs font-bold">
                                {(
                                    [
                                        ["mcq", "اختيار من متعدد", ListChecks],
                                        ["essay", "مقالي", PenLine],
                                    ] as const
                                ).map(([k, label, Icon]) => (
                                    <button key={k} type="button" onClick={() => setType(idx, k)} className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${type === k ? "bg-background shadow-sm text-foreground" : "text-muted-foreground"}`}>
                                        <Icon className="h-3.5 w-3.5" /> {label}
                                    </button>
                                ))}
                            </div>
                            <label className="flex items-center gap-1.5 rounded-xl bg-muted px-2.5 py-1 text-xs font-bold">
                                الدرجة
                                <input
                                    type="number"
                                    min={0}
                                    step={0.5}
                                    value={q.points ?? 1}
                                    onChange={(e) => update(idx, { points: Math.max(0, parseFloat(e.target.value) || 0) })}
                                    className="w-12 bg-background rounded-md px-1.5 py-0.5 text-center outline-none"
                                />
                            </label>
                            <div className="ms-auto flex items-center gap-0.5 text-muted-foreground">
                                <Button variant="ghost" size="icon" className="h-8 w-8" title="لفوق" disabled={idx === 0} onClick={() => move(idx, -1)}>
                                    <ChevronUp className="h-4 w-4" />
                                </Button>
                                <Button variant="ghost" size="icon" className="h-8 w-8" title="لتحت" disabled={idx === questions.length - 1} onClick={() => move(idx, 1)}>
                                    <ChevronDown className="h-4 w-4" />
                                </Button>
                                <Button variant="ghost" size="icon" className="h-8 w-8" title="نسخة من السؤال" onClick={() => duplicate(idx)}>
                                    <Copy className="h-4 w-4" />
                                </Button>
                                <Button variant="ghost" size="icon" className="h-8 w-8 text-rose-500 hover:text-rose-600" title="احذف السؤال" onClick={() => remove(idx)}>
                                    <Trash2 className="h-4 w-4" />
                                </Button>
                            </div>
                        </div>

                        {/* question + image */}
                        <div className="flex flex-col md:flex-row gap-3">
                            <div className="flex-1 min-w-0">
                                <RichEditor value={q.text} onChange={(v) => update(idx, { text: v })} importPaste placeholder={q.imageUrl ? "اكتب السؤال (اختياري لأن فيه صورة)" : "اكتب السؤال هنا..."} addLabel="ضيف معادلة" />
                            </div>
                            <div className="md:w-48 shrink-0">
                                {q.imageUrl ? (
                                    <div className="relative group rounded-xl overflow-hidden bg-muted h-28 md:h-full min-h-20">
                                        <img src={`/api/storage/sign?url=${encodeURIComponent(q.imageUrl)}`} className="w-full h-full object-contain" alt="" />
                                        <button
                                            type="button"
                                            onClick={() => update(idx, { imageUrl: "" })}
                                            className="absolute top-1.5 left-1.5 h-7 w-7 rounded-full bg-black/60 text-white flex items-center justify-center opacity-80 hover:opacity-100"
                                            title="شيل الصورة"
                                        >
                                            <X className="h-4 w-4" />
                                        </button>
                                    </div>
                                ) : (
                                    <FileUploader label="ضيف صورة (اختياري)" folder="questions" accept="image/*" onUploadComplete={(url) => update(idx, { imageUrl: url })} />
                                )}
                            </div>
                        </div>

                        {/* answers */}
                        {type === "mcq" ? (
                            <div className="space-y-2">
                                <div className="text-xs font-bold text-muted-foreground">الخيارات — دوس على الدايرة جنب الإجابة الصح</div>
                                <div className="grid md:grid-cols-2 gap-2">
                                    {q.options.map((opt, o) => {
                                        const right = q.correctAnswer === o
                                        return (
                                            <div key={o} className={`flex items-center gap-2 rounded-xl p-1.5 pe-2 transition ${right ? "bg-emerald-500/15 ring-1 ring-emerald-500/50" : "bg-muted/50"}`}>
                                                <button
                                                    type="button"
                                                    onClick={() => update(idx, { correctAnswer: o })}
                                                    title="دي الإجابة الصح"
                                                    className={`h-8 w-8 shrink-0 rounded-full flex items-center justify-center transition ${right ? "bg-emerald-500 text-white" : "border-2 border-muted-foreground/30 text-transparent hover:border-emerald-500"}`}
                                                >
                                                    <Check className="h-4 w-4" />
                                                </button>
                                                <RichEditor compact importPaste value={opt} onChange={(v) => setOption(idx, o, v)} placeholder={`الخيار ${o + 1}`} />
                                                {q.options.length > MIN_OPTS && (
                                                    <button type="button" onClick={() => removeOption(idx, o)} className="text-muted-foreground hover:text-rose-500" title="احذف الخيار">
                                                        <X className="h-4 w-4" />
                                                    </button>
                                                )}
                                            </div>
                                        )
                                    })}
                                </div>
                                {q.options.length < MAX_OPTS && (
                                    <button type="button" onClick={() => addOption(idx)} className="text-xs font-bold text-primary flex items-center gap-1">
                                        <Plus className="h-3.5 w-3.5" /> ضيف خيار
                                    </button>
                                )}
                            </div>
                        ) : (
                            <div className="space-y-2">
                                <div className="rounded-xl bg-primary/5 px-4 py-3 text-sm text-muted-foreground flex items-center gap-2">
                                    <PenLine className="h-4 w-4 text-primary shrink-0" /> الطالب هيكتب الإجابة بنفسه (اللصق ممنوع) ويقدر يضيف معادلات، وإنت اللي هتصححها.
                                </div>
                                {(() => {
                                    const on = photoAllowed(q, kind)
                                    return (
                                        <button type="button" onClick={() => update(idx, { photo: !on })} className="w-full flex items-center gap-3 rounded-xl bg-muted/50 hover:bg-muted px-4 py-3 text-right transition">
                                            <Camera className={`h-5 w-5 shrink-0 ${on ? "text-primary" : "text-muted-foreground"}`} />
                                            <span className="flex-1 min-w-0">
                                                <span className="block text-sm font-bold">الطالب يقدر يصوّر إجابته ويرفعها</span>
                                                <span className="block text-[11px] text-muted-foreground">
                                                    {kind === "exam" ? "في الامتحان مقفولة من الأول، لأن الطالب ممكن يصوّر الإجابة من الكتاب." : "لحد 3 صور للسؤال، ويقدر يقصها ويكتب عليها قبل الرفع."}
                                                </span>
                                            </span>
                                            <span className={`relative h-6 w-11 shrink-0 rounded-full transition ${on ? "bg-primary" : "bg-muted-foreground/30"}`}>
                                                <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? "right-0.5" : "right-[1.375rem]"}`} />
                                            </span>
                                        </button>
                                    )
                                })()}
                            </div>
                        )}

                        {issues.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                                {issues.map((p) => (
                                    <span key={p} className="flex items-center gap-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[11px] font-bold px-2.5 py-1">
                                        <AlertTriangle className="h-3 w-3" /> {p}
                                    </span>
                                ))}
                            </div>
                        )}
                    </div>
                )
            })}

            {/* add */}
            <div className="grid grid-cols-2 gap-3">
                <button type="button" onClick={() => add("mcq")} className="rounded-2xl border-2 border-dashed border-primary/30 hover:border-primary hover:bg-primary/5 p-4 font-bold text-primary flex items-center justify-center gap-2 transition">
                    <ListChecks className="h-5 w-5" /> سؤال اختيار من متعدد
                </button>
                <button type="button" onClick={() => add("essay")} className="rounded-2xl border-2 border-dashed border-primary/30 hover:border-primary hover:bg-primary/5 p-4 font-bold text-primary flex items-center justify-center gap-2 transition">
                    <PenLine className="h-5 w-5" /> سؤال مقالي
                </button>
            </div>
        </div>
    )
}
