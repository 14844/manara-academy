/**
 * Text with equations, stored as ONE plain string so answers, questions and options keep working everywhere:
 *   "النتيجة هي ⟦c:2H_2+O_2\rightarrow2H_2O⟧ وده تفاعل احتراق"
 * ⟦c:…⟧ = chemistry (letters upright), ⟦m:…⟧ = math/physics. The LaTeX inside never shows to anyone;
 * it is rendered as a real equation. Strings without markers are plain text (all old data).
 */

export type EqMode = "c" | "m"
export type Seg = { t: "text"; v: string } | { t: "eq"; v: string; mode: EqMode }

const RE = /⟦([cm]):([^⟧]*)⟧/g

export const hasEq = (s: unknown) => typeof s === "string" && s.includes("⟦")

/** string → segments. Always starts and ends with a text segment, and text/eq alternate. */
export function parseRich(s: string): Seg[] {
    const out: Seg[] = []
    let last = 0
    let text = ""
    for (const m of (s || "").matchAll(RE)) {
        text += s.slice(last, m.index)
        out.push({ t: "text", v: text })
        text = ""
        out.push({ t: "eq", v: m[2], mode: m[1] as EqMode })
        last = (m.index || 0) + m[0].length
    }
    out.push({ t: "text", v: text + (s || "").slice(last) })
    return out
}

/** segments → string (equation LaTeX can never break out of its marker) */
export function joinRich(segs: Seg[]): string {
    return segs.map((g) => (g.t === "text" ? g.v.replace(/[⟦⟧]/g, "") : `⟦${g.mode}:${g.v.replace(/[⟦⟧]/g, "").trim()}⟧`)).join("")
}

/** The typed text only (equations excluded): used by the anti-paste checks, which equations must not trigger. */
export const plainText = (s: string) => (s || "").replace(RE, " ")

/** Answered = has typed text or at least one non-empty equation. */
export const richFilled = (s: unknown) => typeof s === "string" && (plainText(s).trim().length > 0 || parseRich(s).some((g) => g.t === "eq" && g.v.trim()))

/**
 * Text pasted by a TEACHER from ChatGPT / Gemini / Word often carries LaTeX like $H_2O$, \( x^2 \), $$…$$ or \[…\].
 * Turn those into real equations so the student never sees the backslashes.
 */
export function importLatex(s: string): string {
    if (!s || !/[$\\]/.test(s)) return s
    const eq = (body: string) => {
        const v = body.trim()
        if (!v) return ""
        // \ce{…}, or only element symbols + numbers / charges / arrows → chemistry (letters upright)
        const rest = v.replace(/\\(ce|rightarrow|longrightarrow|leftarrow|rightleftharpoons|to|uparrow|downarrow|cdot|xrightarrow|Delta|text|mathrm)\b/g, "").replace(/[A-Z][a-z]?/g, "")
        const chem = /\\ce\{/.test(v) || (/[A-Z]/.test(v) && /^[\s\d()[\]{}_^+\-·.=]*$/.test(rest))
        const clean = chem ? v.replace(/\\ce\{([^}]*)\}/g, (_, x: string) => x.replace(/->/g, "\\rightarrow ").replace(/<=>/g, "\\rightleftharpoons ").replace(/([A-Za-z)\]])(\d+)/g, "$1_{$2}")) : v
        return `⟦${chem ? "c" : "m"}:${clean.replace(/[⟦⟧]/g, "")}⟧`
    }
    return s
        .replace(/\$\$([\s\S]+?)\$\$/g, (_, b) => eq(b))
        .replace(/\\\[([\s\S]+?)\\\]/g, (_, b) => eq(b))
        .replace(/\\\(([\s\S]+?)\\\)/g, (_, b) => eq(b))
        .replace(/(^|[^\\$])\$([^$\n]+?)\$/g, (_, pre, b) => pre + eq(b))
}
