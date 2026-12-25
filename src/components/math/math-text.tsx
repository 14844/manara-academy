"use client"

import { Fragment, useEffect, useState } from "react"
import { hasEq, parseRich, type EqMode } from "@/lib/rich-text"

/** Renders text that may contain equations (see lib/rich-text). Plain strings render as-is. */

type Render = (latex: string, opts?: any) => string
let renderer: Promise<Render> | null = null
function loadRenderer(): Promise<Render> {
    if (!renderer) {
        if (typeof document !== "undefined" && !document.getElementById("mathlive-static-css")) {
            const l = document.createElement("link")
            l.id = "mathlive-static-css"
            l.rel = "stylesheet"
            l.href = "/mathlive/static.css"
            document.head.appendChild(l)
        }
        renderer = import("mathlive/ssr").then((m) => m.convertLatexToMarkup as Render)
    }
    return renderer
}

// LaTeX commands that could carry links / styles / scripts are never rendered
const BLOCKED = /\\(href|url|htmlData|class|cssId|htmlStyle|style|includegraphics|data|html)\b/g
const cleanLatex = (s: string) => s.replace(BLOCKED, "")
const cleanHtml = (h: string) => h.replace(/<\/?a\b[^>]*>/gi, "").replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "").replace(/javascript:/gi, "")

export const eqLatex = (v: string, mode: EqMode) => (mode === "c" ? `\\mathrm{${cleanLatex(v)}}` : cleanLatex(v))

export function Equation({ latex, mode, className = "" }: { latex: string; mode: EqMode; className?: string }) {
    const [html, setHtml] = useState<string | null>(null)
    useEffect(() => {
        let alive = true
        loadRenderer()
            .then((r) => {
                if (!alive) return
                try {
                    setHtml(cleanHtml(r(eqLatex(latex, mode), { defaultMode: "inline-math" })))
                } catch {
                    setHtml("")
                }
            })
            .catch(() => alive && setHtml(""))
        return () => {
            alive = false
        }
    }, [latex, mode])
    if (html === null) return <span className={`inline-block h-5 w-16 rounded bg-muted animate-pulse align-middle ${className}`} />
    return <span dir="ltr" className={`inline-block max-w-full overflow-x-auto overflow-y-hidden align-middle px-1 py-0.5 [unicode-bidi:isolate] ${className}`} dangerouslySetInnerHTML={{ __html: html || "؟" }} />
}

export function MathText({ text, className = "" }: { text?: string | null; className?: string }) {
    const s = text || ""
    if (!hasEq(s)) return <span className={`whitespace-pre-wrap ${className}`}>{s}</span>
    return (
        <span className={`whitespace-pre-wrap ${className}`}>
            {parseRich(s).map((g, i) => (
                <Fragment key={i}>{g.t === "text" ? g.v : <Equation latex={g.v} mode={g.mode} className="text-[1.15em]" />}</Fragment>
            ))}
        </span>
    )
}
