"use client"

import { useState, type ReactNode } from "react"
import { Pencil, Trash2, Sigma } from "lucide-react"
import { hasEq, importLatex, joinRich, parseRich, type EqMode, type Seg } from "@/lib/rich-text"
import { Equation } from "./math-text"
import { EquationDialog } from "./equation-dialog"

/**
 * Text + equations, edited the simple way: the student (or teacher) writes in normal boxes and adds
 * equations with one button. Each equation shows as a card (tap to edit), and writing continues under it.
 * The value is still one string (lib/rich-text), so saving / grading need no changes.
 */

export type TextBoxProps = { value: string; onChange: (v: string) => void; placeholder: string; first: boolean; last: boolean }

export function RichEditor({
    value,
    onChange,
    placeholder,
    renderText,
    protect,
    compact,
    extra,
    addLabel = "معادلة",
    importPaste,
}: {
    value: string
    onChange: (v: string) => void
    placeholder?: string
    /** custom text box (the exam's paste-proof box). Default: a plain auto-growing textarea / input. */
    renderText?: (p: TextBoxProps) => ReactNode
    protect?: () => void
    /** one-line (MCQ options) */
    compact?: boolean
    /** more buttons next to "add equation" (e.g. photo answer) */
    extra?: ReactNode
    addLabel?: string
    /** teacher fields: equations pasted from ChatGPT / Gemini / Word ($…$, \(…\)) become real equations */
    importPaste?: boolean
}) {
    const segs = parseRich(value)
    const [edit, setEdit] = useState<{ i: number | null; latex: string; mode?: EqMode } | null>(null)

    const commit = (next: Seg[]) => onChange(joinRich(next))
    const setText = (i: number, v: string) =>
        hasEq(v) ? commit([...segs.slice(0, i), ...parseRich(v), ...segs.slice(i + 1)]) : commit(segs.map((g, k) => (k === i ? { t: "text", v } : g)))
    const onPaste = (i: number) => (e: React.ClipboardEvent<HTMLTextAreaElement | HTMLInputElement>) => {
        if (!importPaste) return
        const raw = e.clipboardData.getData("text/plain")
        const conv = importLatex(raw)
        if (conv === raw) return
        e.preventDefault()
        const el = e.currentTarget
        const cur = el.value
        setText(i, cur.slice(0, el.selectionStart ?? cur.length) + conv + cur.slice(el.selectionEnd ?? cur.length))
    }
    const removeEq = (i: number) => {
        const a = segs[i - 1]?.v || ""
        const b = segs[i + 1]?.v || ""
        const merged: Seg = { t: "text", v: a && b ? `${a}${/\s$/.test(a) ? "" : " "}${b}` : a + b }
        commit([...segs.slice(0, i - 1), merged, ...segs.slice(i + 2)])
    }
    const saveEq = (latex: string, mode: EqMode) => {
        if (!edit) return
        if (edit.i === null) {
            // new equation goes at the end, with an empty box after it to keep writing
            commit([...segs, { t: "eq", v: latex, mode }, { t: "text", v: "" }])
        } else {
            commit(segs.map((g, k) => (k === edit.i ? { t: "eq", v: latex, mode } : g)))
        }
        setEdit(null)
    }

    const eqCount = segs.filter((g) => g.t === "eq").length
    const textBox = (g: Seg, i: number) => {
        const first = i === 0
        const last = i === segs.length - 1
        const ph = first ? placeholder || "اكتب هنا..." : last ? "كمّل كتابة هنا (اختياري)..." : "اكتب هنا لو محتاج..."
        const p: TextBoxProps = { value: g.v, onChange: (v) => setText(i, v), placeholder: ph, first, last }
        if (renderText) return renderText(p)
        return compact ? (
            <input value={g.v} onChange={(e) => p.onChange(e.target.value)} onPaste={onPaste(i)} placeholder={first ? placeholder : ""} className={`bg-transparent outline-none text-sm font-medium py-1.5 ${last ? "flex-1 min-w-10" : "field-sizing-content min-w-3 max-w-full"}`} />
        ) : (
            <textarea
                value={g.v}
                onChange={(e) => p.onChange(e.target.value)}
                onPaste={onPaste(i)}
                placeholder={ph}
                rows={first ? 3 : 1}
                className={`w-full field-sizing-content ${first ? "min-h-24" : "min-h-11"} rounded-xl border bg-background px-3 py-2.5 text-base leading-relaxed outline-none focus:border-primary transition resize-none`}
            />
        )
    }

    const dialog = <EquationDialog open={!!edit} initial={edit?.latex} initialMode={edit?.mode} onClose={() => setEdit(null)} onDone={saveEq} protect={protect} onDelete={edit && edit.i !== null ? () => { removeEq(edit.i as number); setEdit(null) } : undefined} />

    if (compact) {
        return (
            <div className="flex-1 min-w-0 flex flex-wrap items-center gap-1">
                {segs.map((g, i) =>
                    g.t === "text" ? (
                        <span key={i} className="contents">
                            {textBox(g, i)}
                        </span>
                    ) : (
                        <button key={i} type="button" onClick={() => setEdit({ i, latex: g.v, mode: g.mode })} title="اضغط للتعديل" className="group relative rounded-lg bg-background border px-2 py-1 hover:border-primary transition">
                            <Equation latex={g.v} mode={g.mode} />
                            <span
                                role="button"
                                aria-label="احذف المعادلة"
                                onClick={(e) => {
                                    e.stopPropagation()
                                    removeEq(i)
                                }}
                                className="absolute -top-2 -left-2 hidden group-hover:flex h-5 w-5 rounded-full bg-rose-500 text-white items-center justify-center"
                            >
                                <Trash2 className="h-3 w-3" />
                            </span>
                        </button>
                    ),
                )}
                <button type="button" onClick={() => setEdit({ i: null, latex: "" })} title="ضيف معادلة" className="h-7 w-7 shrink-0 rounded-lg text-primary hover:bg-primary/10 flex items-center justify-center">
                    <Sigma className="h-4 w-4" />
                </button>
                {dialog}
            </div>
        )
    }

    return (
        <div className="space-y-2">
            {segs.map((g, i) =>
                g.t === "text" ? (
                    <div key={i}>{textBox(g, i)}</div>
                ) : (
                    <div key={i} className="flex items-center gap-2 rounded-xl border border-primary/20 bg-primary/5 p-2 ps-3">
                        <button type="button" onClick={() => setEdit({ i, latex: g.v, mode: g.mode })} className="flex-1 min-w-0 text-right py-1.5 overflow-hidden" title="اضغط للتعديل">
                            <Equation latex={g.v} mode={g.mode} className="text-xl" />
                        </button>
                        <button type="button" onClick={() => setEdit({ i, latex: g.v, mode: g.mode })} className="h-9 w-9 shrink-0 rounded-lg text-muted-foreground hover:bg-background hover:text-primary flex items-center justify-center" title="عدّل المعادلة">
                            <Pencil className="h-4 w-4" />
                        </button>
                        <button type="button" onClick={() => removeEq(i)} className="h-9 w-9 shrink-0 rounded-lg text-muted-foreground hover:bg-background hover:text-rose-600 flex items-center justify-center" title="احذف المعادلة">
                            <Trash2 className="h-4 w-4" />
                        </button>
                    </div>
                ),
            )}
            <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => setEdit({ i: null, latex: "" })} className="h-10 rounded-xl bg-primary/10 text-primary hover:bg-primary/15 px-4 text-sm font-bold flex items-center gap-2 transition">
                    <Sigma className="h-4 w-4" /> {addLabel}
                    {eqCount > 0 && <span className="rounded-full bg-primary/15 px-1.5 text-[11px]">{eqCount}</span>}
                </button>
                {extra}
            </div>
            {dialog}
        </div>
    )
}
