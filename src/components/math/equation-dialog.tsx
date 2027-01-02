"use client"

import { useEffect, useRef, useState } from "react"
import { Loader2, Delete, CornerDownLeft } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import type { EqMode } from "@/lib/rich-text"

/**
 * The equation popup. The student types the formula himself; buttons only add what a keyboard can't
 * (small numbers, charges, arrows, fractions…). Nothing technical (backslashes, braces) is ever shown.
 */

type Key = { label: string; ins: string; hint?: string; wide?: boolean }
const CHEM: Key[] = [
    { label: "→", ins: "\\rightarrow ", hint: "سهم التفاعل" },
    { label: "⇌", ins: "\\rightleftharpoons ", hint: "تفاعل انعكاسي" },
    { label: "+", ins: "+", hint: "زائد" },
    { label: "·", ins: "\\cdot ", hint: "ماء تبلّر" },
    { label: "X²", ins: "^{#?}", hint: "رقم أو شحنة فوق" },
    { label: "X₂", ins: "_{#?}", hint: "رقم صغير تحت" },
    { label: "X⁺", ins: "^{+}", hint: "شحنة موجبة" },
    { label: "X⁻", ins: "^{-}", hint: "شحنة سالبة" },
    { label: "↑", ins: "\\uparrow ", hint: "غاز متصاعد" },
    { label: "↓", ins: "\\downarrow ", hint: "راسب" },
    { label: "(aq)", ins: "_{(aq)}", hint: "محلول" },
    { label: "(s)", ins: "_{(s)}", hint: "صلب" },
    { label: "(l)", ins: "_{(l)}", hint: "سائل" },
    { label: "(g)", ins: "_{(g)}", hint: "غاز" },
    { label: "Δ فوق السهم", ins: "\\xrightarrow{\\Delta}", hint: "تسخين", wide: true },
    { label: "شرط فوق السهم", ins: "\\xrightarrow{#?}", hint: "اكتب الشرط أو العامل الحفاز", wide: true },
]
const MATH: Key[] = [
    { label: "a⁄b", ins: "\\frac{#?}{#?}", hint: "كسر" },
    { label: "√", ins: "\\sqrt{#?}", hint: "جذر" },
    { label: "xⁿ", ins: "^{#?}", hint: "أُس" },
    { label: "xₙ", ins: "_{#?}", hint: "رقم صغير تحت" },
    { label: "×", ins: "\\times " },
    { label: "÷", ins: "\\div " },
    { label: "±", ins: "\\pm " },
    { label: "=", ins: "=" },
    { label: "≠", ins: "\\ne " },
    { label: "≤", ins: "\\le " },
    { label: "≥", ins: "\\ge " },
    { label: "≈", ins: "\\approx " },
    { label: "π", ins: "\\pi " },
    { label: "θ", ins: "\\theta " },
    { label: "°", ins: "^{\\circ}", hint: "درجة" },
    { label: "Δ", ins: "\\Delta " },
    { label: "∞", ins: "\\infty " },
    { label: "( )", ins: "\\left(#?\\right)" },
    { label: "→", ins: "\\rightarrow " },
    { label: "sin", ins: "\\sin " },
    { label: "cos", ins: "\\cos " },
    { label: "tan", ins: "\\tan " },
    { label: "log", ins: "\\log " },
    { label: "|x|", ins: "\\left|#?\\right|" },
]

const MODE_KEY = "eq_mode"

let ml: Promise<any> | null = null
const loadMathLive = () => {
    if (!ml) {
        ml = import("mathlive").then((m) => {
            m.MathfieldElement.fontsDirectory = "/mathlive/fonts/"
            m.MathfieldElement.soundsDirectory = null
            // keep it simple: no built-in keyboard / menu icons inside the field
            if (!document.getElementById("mf-clean-css")) {
                const s = document.createElement("style")
                s.id = "mf-clean-css"
                s.textContent = "math-field::part(virtual-keyboard-toggle),math-field::part(menu-toggle){display:none}"
                document.head.appendChild(s)
            }
            return m
        })
    }
    return ml
}

/**
 * Chemistry: a number right after an element or a closing bracket becomes a small number (H2O → H₂O, (OH)2 → (OH)₂).
 * Leaves commands, coefficients (the 2 in 2H₂O) and what's already small/raised untouched.
 */
export function chemNormalize(v: string): string {
    let out = ""
    let i = 0
    let prev: "el" | "sub" | "cmd" | "other" = "other"
    while (i < v.length) {
        const c = v[i]
        if (c === "\\") {
            let j = i + 1
            while (j < v.length && /[A-Za-z]/.test(v[j])) j++
            if (j === i + 1) j++
            out += v.slice(i, j)
            i = j
            prev = "cmd"
            continue
        }
        if ((c === "_" || c === "^") && v[i + 1] === "{") {
            let d = 0
            let j = i + 1
            for (; j < v.length; j++) {
                if (v[j] === "{") d++
                else if (v[j] === "}" && --d === 0) {
                    j++
                    break
                }
            }
            out += v.slice(i, j)
            i = j
            prev = c === "_" ? "sub" : "other"
            continue
        }
        if (/\d/.test(c) && (prev === "el" || prev === "sub")) {
            let j = i
            while (j < v.length && /\d/.test(v[j])) j++
            const digits = v.slice(i, j)
            if (prev === "el") out += `_{${digits}}`
            else if (/_\{\d+\}$/.test(out)) out = out.slice(0, -1) + digits + "}"
            else out += digits
            i = j
            prev = "sub"
            continue
        }
        out += c
        if (/[A-Za-z)\]]/.test(c)) prev = "el"
        else if (c !== "{" && c !== "}") prev = "other"
        i++
    }
    return out
}
export function EquationDialog({
    open,
    onClose,
    onDone,
    initial,
    initialMode,
    protect,
    onDelete,
}: {
    open: boolean
    onClose: () => void
    onDone: (latex: string, mode: EqMode) => void
    initial?: string
    initialMode?: EqMode
    /** student exams: pasting into the equation is refused too */
    protect?: () => void
    /** editing an existing equation → offer to delete it */
    onDelete?: () => void
}) {
    const host = useRef<HTMLDivElement>(null)
    const mf = useRef<any>(null)
    const [ready, setReady] = useState(false)
    const [empty, setEmpty] = useState(true)
    const [mode, setMode] = useState<EqMode>("c")
    const modeRef = useRef(mode)
    modeRef.current = mode

    // open: build a fresh editor with the starting value
    useEffect(() => {
        if (!open) return
        let alive = true
        const m0: EqMode = initialMode || ((typeof localStorage !== "undefined" && (localStorage.getItem(MODE_KEY) as EqMode)) || "c")
        setMode(m0 === "m" ? "m" : "c")
        setReady(false)
        loadMathLive().then((M) => {
            // the dialog content mounts a tick after open
            requestAnimationFrame(() => {
                if (!alive || !host.current) return
                host.current.innerHTML = ""
                const f = new M.MathfieldElement()
                f.setAttribute("dir", "ltr")
                // options can only be set once the field is on the page
                host.current.appendChild(f)
                f.mathVirtualKeyboardPolicy = "manual"
                f.smartFence = false
                f.smartSuperscript = false
                f.popoverPolicy = "off"
                f.mathModeSpace = "\\:"
                f.menuItems = []
                f.style.cssText = "width:100%;font-size:26px;padding:14px 16px;border-radius:14px;border:2px solid color-mix(in oklab, var(--primary) 35%, transparent);background:var(--background);color:var(--foreground);min-height:72px;outline:none;--caret-color:var(--primary);--selection-background-color:color-mix(in oklab, var(--primary) 20%, transparent);--contains-highlight-background-color:transparent;--placeholder-color:var(--primary);"
                const apply = (md: EqMode) => {
                    f.letterShapeStyle = md === "c" ? "upright" : "tex"
                    f.inlineShortcuts = md === "c" ? {} : undefined
                }
                apply(m0 === "m" ? "m" : "c")
                ;(f as any)._apply = apply
                f.value = initial || ""
                f.addEventListener("input", () => {
                    if (modeRef.current === "c" && f.position === f.lastOffset) {
                        const next = chemNormalize(f.value)
                        if (next !== f.value) {
                            f.setValue(next, { silenceNotifications: true })
                            f.position = f.lastOffset
                        }
                    }
                    setEmpty(!f.value.trim())
                })
                if (protect) {
                    const stop = (e: Event) => {
                        e.preventDefault()
                        e.stopImmediatePropagation()
                        protect()
                    }
                    f.addEventListener("paste", stop, { capture: true })
                    f.addEventListener("drop", stop, { capture: true })
                }
                // phones: use the normal keyboard (MathLive would otherwise block it and wait for its own)
                const sinkFix = () => {
                    const sink = f.shadowRoot?.querySelector(".ML__keyboard-sink, [inputmode]") as HTMLElement | null
                    if (sink && sink.getAttribute("inputmode") !== "text") {
                        sink.setAttribute("inputmode", "text")
                        sink.setAttribute("autocapitalize", "off")
                        sink.setAttribute("autocorrect", "off")
                        sink.setAttribute("spellcheck", "false")
                    }
                }
                sinkFix()
                const sinkEl = f.shadowRoot?.querySelector(".ML__keyboard-sink, [inputmode]")
                if (sinkEl) new MutationObserver(sinkFix).observe(sinkEl, { attributes: true, attributeFilter: ["inputmode"] })
                f.addEventListener("focusin", sinkFix)
                f.addEventListener("pointerdown", sinkFix)
                mf.current = f
                setEmpty(!f.value.trim())
                setReady(true)
                setTimeout(() => f.focus(), 60)
            })
        })
        return () => {
            alive = false
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open])

    const switchMode = (md: EqMode) => {
        setMode(md)
        try {
            localStorage.setItem(MODE_KEY, md)
        } catch {}
        mf.current?._apply?.(md)
        mf.current?.focus()
    }

    const press = (k: Key) => {
        const f = mf.current
        if (!f) return
        f.executeCommand(["insert", k.ins, { selectionMode: k.ins.includes("#?") ? "placeholder" : "after", focus: true }])
        f.focus()
        setEmpty(!f.value.trim())
    }
    const cmd = (c: string) => {
        mf.current?.executeCommand(c)
        mf.current?.focus()
        setEmpty(!mf.current?.value?.trim())
    }

    const done = () => {
        let v = String(mf.current?.value || "")
            .replace(/\\placeholder\{[^}]*\}/g, "")
            .trim()
        if (mode === "c") v = chemNormalize(v)
        if (!v) return
        onDone(v, mode)
    }

    const keys = mode === "c" ? CHEM : MATH
    return (
        <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
            <DialogContent className="font-arabic sm:max-w-2xl w-[calc(100%-1rem)] max-h-[92vh] overflow-y-auto p-4 sm:p-6 gap-4" dir="rtl" onOpenAutoFocus={(e) => e.preventDefault()}>
                <DialogHeader className="text-right space-y-1">
                    <DialogTitle className="text-lg">اكتب المعادلة</DialogTitle>
                    <DialogDescription className="text-right text-xs leading-relaxed">
                        {mode === "c" ? "اكتب العناصر بنفسك، والرقم اللي بعد العنصر بيصغر لوحده: اكتب H2O تظهر H₂O. للشحنة والأسهم استخدم الزراير." : "اكتب الأرقام والحروف بنفسك، والزراير للكسور والجذور والرموز."}
                    </DialogDescription>
                </DialogHeader>

                <div className="flex rounded-xl bg-muted p-1 text-sm font-bold">
                    {(
                        [
                            ["c", "🧪 كيمياء"],
                            ["m", "📐 رياضيات وفيزياء"],
                        ] as const
                    ).map(([k, l]) => (
                        <button key={k} type="button" onClick={() => switchMode(k)} className={`flex-1 rounded-lg py-2 transition ${mode === k ? "bg-background shadow-sm" : "text-muted-foreground"}`}>
                            {l}
                        </button>
                    ))}
                </div>

                <div className="relative">
                    <div ref={host} />
                    {!ready && (
                        <div className="h-[72px] rounded-[14px] border-2 border-primary/30 flex items-center justify-center">
                            <Loader2 className="h-5 w-5 animate-spin text-primary" />
                        </div>
                    )}
                </div>

                <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5" dir="ltr">
                    {keys.map((k) => (
                        <button
                            key={k.label}
                            type="button"
                            title={k.hint}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => press(k)}
                            disabled={!ready}
                            className={`h-11 rounded-xl bg-muted/70 hover:bg-primary/10 hover:text-primary active:scale-95 transition font-bold ${k.wide ? (k.ins.includes("#?") ? "col-span-4 sm:col-span-2 text-xs" : "col-span-2 text-xs") : "text-base"} disabled:opacity-50`}
                        >
                            {k.label}
                        </button>
                    ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => cmd("moveAfterParent")} className="h-9 rounded-xl bg-muted/70 hover:bg-muted px-3 text-xs font-bold flex items-center gap-1.5">
                        <CornerDownLeft className="h-3.5 w-3.5" /> اخرج من الرقم الصغير
                    </button>
                    <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => cmd("deleteBackward")} className="h-9 rounded-xl bg-muted/70 hover:bg-muted px-3 text-xs font-bold flex items-center gap-1.5">
                        <Delete className="h-3.5 w-3.5" /> امسح
                    </button>
                </div>

                <div className="flex gap-2 pt-1">
                    <Button onClick={done} disabled={!ready || empty} className="flex-1 h-11 font-bold">
                        تمام
                    </Button>
                    <Button variant="outline" onClick={onClose} className="h-11">
                        إلغاء
                    </Button>
                    {onDelete && (
                        <Button variant="ghost" onClick={onDelete} className="h-11 text-rose-600 hover:text-rose-700 hover:bg-rose-500/10">
                            احذفها
                        </Button>
                    )}
                </div>
            </DialogContent>
        </Dialog>
    )
}
