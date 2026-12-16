"use client"

import { Canvas } from "@react-three/fiber"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { chemAudio } from "../chem/audio"
import type { InputState } from "../chem/scene"
import { TouchControls } from "../chem/chem-lab"
import { COLS, PART, analyze, heatStep, fmtSI, wireR, type El, type ElState, type Event } from "./circuit"
import { OPT_PART, trace, criticalAngle, nGlass, type OptEl, type OptKind } from "./optics"
import { PhysScene, SPOTS, SPRING_K, type PHeld, type Pendulum, type Spring } from "./scene"

type MsgKind = "info" | "warn" | "danger" | "success"
type Msg = { id: number; kind: MsgKind; text: string; eq?: string }
const KIND_STYLE: Record<MsgKind, string> = {
    info: "bg-sky-50 border-sky-300 text-sky-950",
    warn: "bg-amber-50 border-amber-400 text-amber-950",
    danger: "bg-red-50 border-red-500 text-red-950",
    success: "bg-emerald-50 border-emerald-400 text-emerald-950",
}
const KIND_ICON: Record<MsgKind, string> = { info: "💬", warn: "⚠️", danger: "🚨", success: "✅" }
const f2 = (n: number, d = 2) => (isFinite(n) ? n.toFixed(d) : "∞")

type LogRow = { v: number; i: number }
type Snap = { els: El[]; st: Record<string, ElState>; opt: OptEl[]; hits: ReturnType<typeof trace>; flags: Set<string>; lightsOn: boolean; pend: Pendulum; spring: Spring; log: LogRow[] }
type Exp = { id: string; icon: string; ar: string; intro: string; steps: { ar: string; done: (s: Snap) => boolean }[] }

const has = (s: Snap, kind: string, ok = true) => s.els.some((e) => PART[e.part].kind === kind && (!ok || !e.broken))
const first = (s: Snap, kind: string) => s.els.find((e) => PART[e.part].kind === kind && !e.broken)
const sameNodes = (a: El, b: El) => (a.p === b.p && a.n === b.n) || (a.p === b.n && a.n === b.p)
const resistors = (s: Snap) => s.els.filter((e) => PART[e.part].kind === "resistor" && !e.broken)
const near = (x: number, y: number, tol = 0.04) => isFinite(x) && Math.abs(x - y) <= Math.max(0.5, y * tol)

const EXPERIMENTS: Exp[] = [
    { id: "free", icon: "🧰", ar: "تجربة حرة", intro: "المعمل كله تحت أمرك. خد أي حاجة من الرفوف وجرّب، وأنا هنبهك لو فيه حاجة هتتحرق.", steps: [] },
    {
        id: "ohm",
        icon: "⚡",
        ar: "قانون أوم (V = IR)",
        intro: "هنثبت إن الجهد على المقاومة بيتناسب طردياً مع التيار اللي فيها.",
        steps: [
            { ar: "هات مصدر الجهد من رف الأجهزة ووصّله على اللوحة", done: (s) => has(s, "supply") },
            { ar: "حط مقاومة 100 أوم بين نقطتين جنب بعض", done: (s) => s.els.some((e) => e.part === "r100" && !e.broken) },
            { ar: "وصّل الأميتر توالي في الدايرة لحد ما يقرا تيار", done: (s) => { const a = first(s, "ammeter"); return !!a && Math.abs(s.st[a.id]?.i ?? 0) > 0.002 } },
            { ar: "وصّل الفولتميتر توازي على طرفين المقاومة", done: (s) => { const v = first(s, "voltmeter"); const r = s.els.find((e) => e.part === "r100" && !e.broken); return !!v && !!r && sameNodes(v, r) && Math.abs(s.st[v.id]?.v ?? 0) > 0.1 } },
            { ar: "غيّر جهد المصدر وسجّل 3 قراءات مختلفة (زرار سجّل القراءة)", done: (s) => new Set(s.log.map((r) => r.v.toFixed(1))).size >= 3 },
        ],
    },
    {
        id: "rsp",
        icon: "🔗",
        ar: "التوالي والتوازي بالأوميتر",
        intro: "هنقيس المقاومة المكافئة لمقاومتين توالي وتوازي ونقارنها بالقانون.",
        steps: [
            { ar: "هات الأوميتر ووصّله على طرفين مقاومة لوحدها (من غير مصدر)", done: (s) => { const o = first(s, "ohmmeter"); return !!o && !s.st[o.id]?.live && resistors(s).some((r) => near(s.st[o.id]?.reading ?? Infinity, r.value)) } },
            { ar: "وصّل مقاومتين توالي وقيسهم: R = R₁ + R₂", done: (s) => { const o = first(s, "ohmmeter"); const rs = resistors(s); const x = s.st[o?.id ?? ""]?.reading ?? Infinity; return rs.some((a, i) => rs.some((b, j) => j > i && near(x, a.value + b.value))) } },
            { ar: "وصّلهم توازي وقيس: 1/R = 1/R₁ + 1/R₂", done: (s) => { const o = first(s, "ohmmeter"); const rs = resistors(s); const x = s.st[o?.id ?? ""]?.reading ?? Infinity; return rs.some((a, i) => rs.some((b, j) => j > i && near(x, (a.value * b.value) / (a.value + b.value)))) } },
        ],
    },
    {
        id: "bulbs",
        icon: "💡",
        ar: "اللمبات توالي وتوازي",
        intro: "هنشوف ليه لمبات البيت متوصلة توازي مش توالي.",
        steps: [
            { ar: "نوّر لمبة 2.5 فولت بعمودين (3 فولت) أو بالمصدر", done: (s) => s.els.some((e) => PART[e.part].kind === "bulb" && (s.st[e.id]?.bright ?? 0) > 0.4) },
            { ar: "وصّل لمبتين توالي: هتلاقي نورهم أضعف ونفس التيار فيهم", done: (s) => { const b = s.els.filter((e) => PART[e.part].kind === "bulb" && !e.broken && Math.abs(s.st[e.id]?.i ?? 0) > 0.01); return b.some((x, i) => b.some((y, j) => j > i && !sameNodes(x, y) && Math.abs(Math.abs(s.st[x.id].i) - Math.abs(s.st[y.id].i)) < 0.002)) } },
            { ar: "وصّلهم توازي: كل لمبة عليها نفس الجهد ونورها كامل", done: (s) => { const b = s.els.filter((e) => PART[e.part].kind === "bulb" && !e.broken && (s.st[e.id]?.bright ?? 0) > 0.3); return b.some((x, i) => b.some((y, j) => j > i && sameNodes(x, y))) } },
            { ar: "شيل لمبة من التوازي بالقطاعة ولاحظ التانية لسه منورة", done: (s) => s.flags.has("cut_bulb") && s.els.some((e) => PART[e.part].kind === "bulb" && (s.st[e.id]?.bright ?? 0) > 0.3) },
        ],
    },
    {
        id: "galv",
        icon: "🧭",
        ar: "الجلفانومتر وتحويله لأميتر",
        intro: "الجلفانومتر بيقيس تيارات صغيرة جداً (1 مللي أمبير بس). أي تيار كبير هيحرقه، فخلي بالك!",
        steps: [
            { ar: "هات الجلفانومتر وعمود 1.5 فولت ومقاومة 1 كيلو أوم", done: (s) => has(s, "galvanometer") && has(s, "cell") && s.els.some((e) => e.part === "r1k") },
            { ar: "وصّلهم توالي: I = 1.5 / (1000 + 100) ≈ 1.4 mA", done: (s) => { const g = first(s, "galvanometer"); return !!g && Math.abs(s.st[g.id]?.i ?? 0) > 0.0002 } },
            { ar: "اعكس أطراف العمود وشوف المؤشر بيروح الناحية التانية", done: (s) => s.flags.has("galv+") && s.flags.has("galv-") },
            { ar: "حط مقاومة 10 أوم توازي على الجلفانومتر (مجزئ تيار Shunt)", done: (s) => { const g = first(s, "galvanometer"); return !!g && resistors(s).some((r) => r.value <= 47 && sameNodes(r, g)) } },
        ],
    },
    {
        id: "reflect",
        icon: "🪞",
        ar: "انعكاس الضوء (المرآة المستوية)",
        intro: "هنثبت إن زاوية السقوط بتساوي زاوية الانعكاس.",
        steps: [
            { ar: "حط ليزر على طاولة البصريات", done: (s) => s.opt.some((o) => o.kind === "laser") },
            { ar: "حط مرآة مستوية في طريق الشعاع", done: (s) => s.hits.hits.some((h) => h.kind.includes("مستوية")) },
            { ar: "اطفي نور المعمل علشان الشعاع يبان", done: (s) => !s.lightsOn },
            { ar: "لف المرآة لزاوية تانية ولاحظ θi = θr", done: (s) => s.flags.has("rotated_mirror") && s.hits.hits.some((h) => h.kind.includes("مستوية") && h.inc > 10) },
        ],
    },
    {
        id: "concave",
        icon: "🥣",
        ar: "بؤرة المرآة المقعرة",
        intro: "المرآة المقعرة بتجمع الأشعة الموازية في البؤرة، وبعدها f = R/2 = 20 سم.",
        steps: [
            { ar: "حط ليزر وخليه 3 أشعة متوازية (اضغط عليه)", done: (s) => s.opt.some((o) => o.kind === "laser" && (o.beams ?? 1) > 1) },
            { ar: "حط مرآة مقعرة قدام الأشعة", done: (s) => s.hits.hits.some((h) => h.kind.includes("مقعرة")) },
            { ar: "اطفي النور وشوف الأشعة المنعكسة بتتجمع في نقطة واحدة (البؤرة) على بعد 20 سم", done: (s) => !s.lightsOn && s.opt.some((o) => o.kind === "concave" && (s.hits.owners[o.id] ?? 0) >= 3) },
        ],
    },
    {
        id: "lens",
        icon: "🔍",
        ar: "البعد البؤري للعدسة المحدبة",
        intro: "العدسة المحدبة بتكسر الأشعة الموازية وتجمعها في البؤرة على بعد f = 20 سم.",
        steps: [
            { ar: "حط ليزر بـ 3 أشعة متوازية", done: (s) => s.opt.some((o) => o.kind === "laser" && (o.beams ?? 1) > 1) },
            { ar: "حط عدسة محدبة قدامه", done: (s) => s.hits.hits.some((h) => h.kind.includes("عدسة محدبة")) },
            { ar: "حط الشاشة عند البؤرة اللي الأشعة بتتجمع فيها", done: (s) => focused(s) },
            { ar: "جرّب العدسة المقعرة وشوف الأشعة بتتفرق", done: (s) => s.hits.hits.some((h) => h.kind.includes("عدسة مقعرة")) },
        ],
    },
    {
        id: "prism",
        icon: "🌈",
        ar: "تحليل الضوء بالمنشور",
        intro: "الضوء الأبيض فيه ألوان كتير، وكل لون معامل انكساره مختلف شوية، فالمنشور بيفصلهم.",
        steps: [
            { ar: "حط مصدر الضوء الأبيض على الطاولة", done: (s) => s.opt.some((o) => o.kind === "white") },
            { ar: "حط المنشور قدامه", done: (s) => s.hits.hits.some((h) => h.owner && s.opt.find((o) => o.id === h.owner)?.kind === "prism") },
            { ar: "اطفي النور وشوف الطيف (لف المنشور لو الألوان مش واضحة)", done: (s) => !s.lightsOn && s.hits.hits.filter((h) => s.opt.find((o) => o.id === h.owner)?.kind === "prism").length >= 2 },
        ],
    },
    {
        id: "tir",
        icon: "💎",
        ar: "الانعكاس الكلي والزاوية الحرجة",
        intro: `لما الضوء يطلع من الزجاج للهوا بزاوية أكبر من الزاوية الحرجة (حوالي ${criticalAngle().toFixed(0)}°) بينعكس كله جوه الزجاج.`,
        steps: [
            { ar: "حط ليزر ونص الأسطوانة الزجاج قدامه (الناحية المدورة للّيزر)", done: (s) => s.opt.some((o) => o.kind === "semi") && s.hits.hits.some((h) => s.opt.find((o) => o.id === h.owner)?.kind === "semi") },
            { ar: "لف نص الأسطوانة شوية شوية وشوف الشعاع الخارج بيبعد عن العمود", done: (s) => s.hits.hits.some((h) => h.kind.includes("خروج") && h.inc > 20) },
            { ar: "كمّل لحد ما يحصل انعكاس كلي داخلي", done: (s) => s.hits.hits.some((h) => h.tir) },
        ],
    },
    {
        id: "pend",
        icon: "⏱️",
        ar: "البندول البسيط وحساب g",
        intro: "زمن الذبذبة بيعتمد على طول الخيط بس (للزوايا الصغيرة): T = 2π√(L/g).",
        steps: [
            { ar: "روح للبندول في الركن الشمال واضغط عليه", done: (s) => s.flags.has("pend_open") },
            { ar: "شغّل البندول بزاوية صغيرة", done: (s) => s.pend.running },
            { ar: "استنى 10 ذبذبات كاملة واحسب T", done: (s) => s.pend.running && s.pend.count >= 10 },
            { ar: "غيّر الطول وكرّر: T بتزيد مع الطول", done: (s) => s.flags.has("pend_L2") },
        ],
    },
    {
        id: "hooke",
        icon: "🌀",
        ar: "قانون هوك (الزنبرك)",
        intro: `الاستطالة بتتناسب طردياً مع القوة: F = kx، والزنبرك ده k = ${SPRING_K} N/m.`,
        steps: [
            { ar: "روح للزنبرك واضغط عليه", done: (s) => s.flags.has("spring_open") },
            { ar: "علّق ثقل 100 جرام", done: (s) => Math.abs(s.spring.m - 0.1) < 0.01 },
            { ar: "علّق 200 جرام ولاحظ الاستطالة اتضاعفت", done: (s) => Math.abs(s.spring.m - 0.2) < 0.01 },
        ],
    },
]

function focused(s: Snap) {
    const sp = s.hits.spots
    if (sp.length < 3) return false
    let maxD = 0
    for (const a of sp) for (const b of sp) maxD = Math.max(maxD, Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1]))
    return maxD < 0.012
}

function webglOK() {
    try {
        const c = document.createElement("canvas")
        return !!(c.getContext("webgl2") || c.getContext("webgl"))
    } catch {
        return false
    }
}

type Dialog = null | { t: "wire"; len: number } | { t: "supply"; id: string; v: number } | { t: "rheo"; id: string; v: number }

export function PhysicsLab() {
    const [ok, setOk] = useState<boolean | null>(null)
    const els = useRef<El[]>([])
    const states = useRef<Record<string, ElState>>({})
    const [version, setVersion] = useState(0)
    const [opt, setOpt] = useState<OptEl[]>([])
    const [held, setHeld] = useState<PHeld>(null)
    const [pending, setPending] = useState<number | null>(null)
    const [lightsOn, setLightsOn] = useState(true)
    const [showNormals, setShowNormals] = useState(true)
    const [hover, setHover] = useState<string | null>(null)
    const [dialog, setDialog] = useState<Dialog>(null)
    const [panel, setPanel] = useState<null | { t: "opt"; id: string } | { t: "pend" } | { t: "spring" }>(null)
    const [intro, setIntro] = useState(true)
    const [expId, setExpId] = useState("free")
    const [msgs, setMsgs] = useState<Msg[]>([])
    const [muted, setMuted] = useState(false)
    const [quality, setQuality] = useState<"high" | "low">("high")
    const [guideOpen, setGuideOpen] = useState(true)
    const [isTouch, setIsTouch] = useState(false)
    const [log, setLog] = useState<LogRow[]>([])
    const [doneSteps, setDoneSteps] = useState<number[]>([])
    const [, setTick] = useState(0)

    const input = useRef<InputState>({ move: { x: 0, y: 0 }, locked: false, shake: 0, aimId: null, touch: false })
    const pend = useRef<Pendulum>({ L: 0.8, theta: 0, omega: 0, running: false, t: 0, count: 0, lastSign: 0, amp: 10 })
    const spring = useRef<Spring>({ m: 0, x: (0.05 * 9.81) / SPRING_K, v: 0 })
    const flags = useRef(new Set<string>())
    const announced = useRef(new Set<string>())
    const msgId = useRef(0)
    const nextId = useRef(1)
    const acc = useRef(0)
    const doneRef = useRef(new Set<number>())
    const state = useRef({ held, pending, expId, opt, lightsOn, log })
    state.current = { held, pending, expId, opt, lightsOn, log }

    useEffect(() => {
        setOk(webglOK())
        setIsTouch(window.matchMedia("(pointer: coarse)").matches)
        return () => chemAudio.stopAll()
    }, [])
    useEffect(() => chemAudio.setMuted(muted), [muted])

    const say = useCallback((kind: MsgKind, text: string, eq?: string) => {
        const id = ++msgId.current
        setMsgs((m) => [{ id, kind, text, eq }, ...m].slice(0, 5))
    }, [])

    const hits = useMemo(() => trace(opt), [opt])
    const exp = EXPERIMENTS.find((e) => e.id === expId) ?? EXPERIMENTS[0]

    // ---------------- circuit ----------------
    const handleEvents = useCallback(
        (ev: Event[]) => {
            for (const e of ev) {
                const el = els.current.find((x) => x.id === e.id)
                const name = el ? PART[el.part].ar : ""
                if (e.type === "burn") {
                    chemAudio.pop(1.2)
                    setTimeout(() => chemAudio.hiss(), 120)
                    input.current.shake = 0.25
                    flags.current.add(`burn:${el ? PART[el.part].kind : ""}`)
                    say("danger", `💥 ${name} اتحرق! ${e.why} شيله بالقطاعة وهات واحد جديد من الرف.`)
                } else if (e.type === "fuse") {
                    chemAudio.pop(0.8)
                    say("danger", "💥 فيوز الأميتر ضرب! التيار عدّى 3.6 أمبير. غالباً وصلته توازي على المصدر، ومقاومته صغيرة جداً فعمل قصر. الأميتر دايماً بيتوصل توالي.")
                } else if (e.type === "limit") {
                    if (announced.current.has("limit:" + e.id)) continue
                    announced.current.add("limit:" + e.id)
                    chemAudio.clink()
                    say("warn", "⚡ المصدر دخل حماية التيار (CC) وقفل التيار عند 3 أمبير: فيه قصر (Short circuit) أو مقاومة صغيرة جداً. الجهد على أطرافه نزل.")
                } else if (e.type === "warn") {
                    chemAudio.hiss()
                    say("warn", `🔥 ${name}: ${e.why}`)
                }
            }
        },
        [say],
    )

    const recompute = useCallback(() => {
        const r = analyze(els.current)
        states.current = r.states
        handleEvents(r.events)
        for (const e of els.current) {
            const st = r.states[e.id]
            const k = PART[e.part].kind
            if (!st || e.broken) continue
            if (k === "supply" && !st.limited) announced.current.delete("limit:" + e.id)
            if (k === "ohmmeter" && st.live && !announced.current.has("live:" + e.id)) {
                announced.current.add("live:" + e.id)
                say("warn", "الأوميتر متوصل على دايرة فيها مصدر شغال! القراءة كده غلط. لازم تفصل المصدر (أو تشيله) قبل ما تقيس المقاومة.")
            }
            if (k === "ohmmeter" && !st.live) announced.current.delete("live:" + e.id)
            if ((k === "ammeter" || k === "voltmeter") && st.reversed && !announced.current.has("rev:" + e.id)) {
                announced.current.add("rev:" + e.id)
                say("warn", `مؤشر ${PART[e.part].ar} بيروح تحت الصفر: الأطراف معكوسة! الطرف الأحمر (+) لازم يبقى ناحية موجب المصدر.`)
            }
            if (!st.reversed) announced.current.delete("rev:" + e.id)
            if (k === "galvanometer" && Math.abs(st.i) > 0.0002) flags.current.add(st.i > 0 ? "galv+" : "galv-")
            if ((k === "ammeter" || k === "voltmeter") && st.over && !announced.current.has("over:" + e.id)) {
                announced.current.add("over:" + e.id)
                say("warn", `${PART[e.part].ar}: المؤشر خبط في آخر التدريج! القيمة أكبر من مدى الجهاز.`)
            }
            if (!st.over) announced.current.delete("over:" + e.id)
        }
        setVersion((v) => v + 1)
    }, [handleEvents, say])

    const nodeName = (i: number) => `${String.fromCharCode(65 + (i % COLS))}${Math.floor(i / COLS) + 1}`

    const place = (a: number, b: number) => {
        const h = state.current.held
        if (h?.kind !== "part") return
        const part = PART[h.id]
        const dc = Math.abs((a % COLS) - (b % COLS))
        const dr = Math.abs(Math.floor(a / COLS) - Math.floor(b / COLS))
        if (part.kind === "wire") {
            const need = Math.hypot(dc, dr) * 10
            if ((h.len ?? 0) < need - 0.01) return say("warn", `السلك قصير! المسافة بين النقطتين ${need.toFixed(0)} سم والسلك ${h.len} سم بس. قص سلك أطول من البكرة.`)
        } else if (!part.device && dc + dr !== 1) {
            return say("info", "القطعة دي بتتحط بين نقطتين جنب بعض بس. للمسافات البعيدة استخدم سلك.")
        }
        const el: El = { id: `e${nextId.current++}`, part: part.id, p: a, n: b, value: part.kind === "wire" ? h.len ?? 20 : part.value, closed: part.kind === "switch" ? false : undefined, heat: 0 }
        els.current = [...els.current, el]
        chemAudio.clink()
        setPending(null)
        setHeld(null)
        if (part.kind === "wire") say("info", `وصلت سلك ${el.value} سم من ${nodeName(a)} لـ ${nodeName(b)}. مقاومته ${(wireR(el.value) * 1000).toFixed(1)} مللي أوم.`)
        else if (part.polar) say("info", `حطيت ${part.ar}: الموجب (+) على ${nodeName(a)} والسالب على ${nodeName(b)}.`)
        else if (part.kind === "switch") say("info", "حطيت المفتاح وهو مفتوح. اضغط عليه علشان تقفله.")
        else say("info", `حطيت ${part.ar} بين ${nodeName(a)} و ${nodeName(b)}.`)
        recompute()
    }

    const removeEl = (id: string) => {
        const el = els.current.find((e) => e.id === id)
        if (!el) return
        els.current = els.current.filter((e) => e.id !== id)
        chemAudio.clink()
        if (PART[el.part].kind === "bulb") flags.current.add("cut_bulb")
        say("info", PART[el.part].kind === "wire" ? "✂️ قصيت السلك وشلته." : `✂️ فكيت ${PART[el.part].ar}${el.broken ? " المحروق" : ""}.`)
        recompute()
    }

    const deviceInfo = (el: El) => {
        const p = PART[el.part]
        const st = states.current[el.id]
        if (el.broken) return say("danger", `${p.ar} بايظ. شيله بالقطاعة وهات واحد جديد من الرف.`)
        let reading = ""
        if (p.kind === "ammeter") reading = `القراءة: ${fmtSI(st?.reading ?? 0, "A")}`
        if (p.kind === "voltmeter") reading = `القراءة: ${fmtSI(st?.reading ?? 0, "V")}`
        if (p.kind === "galvanometer") reading = `القراءة: ${((st?.reading ?? 0) * 1000).toFixed(3)} mA`
        if (p.kind === "ohmmeter") reading = `القراءة: ${fmtSI(st?.reading ?? Infinity, "Ω")}`
        say("info", `${p.ar}: ${p.tip} ${reading}`, p.formula)
    }

    // ---------------- per-frame ----------------
    const onTick = useCallback(
        (dt: number) => {
            const ev = heatStep(els.current, states.current, dt)
            if (ev.length) {
                handleEvents(ev)
                if (ev.some((e) => e.type === "burn")) recompute()
            }
            acc.current += dt
            if (acc.current > 0.25) {
                acc.current = 0
                setTick((t) => t + 1)
                const e = EXPERIMENTS.find((x) => x.id === state.current.expId)
                if (e && e.steps.length) {
                    const s = state.current
                    const snap: Snap = { els: els.current, st: states.current, opt: s.opt, hits: trace(s.opt), flags: flags.current, lightsOn: s.lightsOn, pend: pend.current, spring: spring.current, log: s.log }
                    let changed = false
                    e.steps.forEach((st, i) => {
                        if (!doneRef.current.has(i) && st.done(snap)) {
                            doneRef.current.add(i)
                            changed = true
                        }
                    })
                    if (changed) {
                        const arr = [...doneRef.current].sort((a, b) => a - b)
                        setDoneSteps(arr)
                        chemAudio.clink()
                        if (arr.length === e.steps.length) say("success", `🎉 خلّصت تجربة "${e.ar}"! جرّب تجربة تانية.`)
                    }
                }
            }
        },
        [handleEvents, recompute, say],
    )

    // ---------------- interactions ----------------
    const onInteract = useCallback(
        (id: string) => {
            chemAudio.ensure()
            const s = state.current
            const h = s.held
            if (id.startsWith("part:")) {
                const pid = id.slice(5)
                if (h?.kind === "part" && h.id === pid) {
                    setHeld(null)
                    setPending(null)
                    return
                }
                setPending(null)
                if (pid === "wire") return setDialog({ t: "wire", len: 20 })
                setHeld({ kind: "part", id: pid })
                chemAudio.clink()
                const p = PART[pid]
                return say(pid === "galvanometer" ? "warn" : "info", `${p.ar}: ${p.tip} اضغط على نقطتين في اللوحة علشان توصّله.`, p.formula)
            }
            if (id === "tool:cutter") {
                setPending(null)
                if (h?.kind === "cutter") return setHeld(null)
                setHeld({ kind: "cutter" })
                return say("info", "مسكت القطاعة ✂️ اضغط على أي سلك أو قطعة على اللوحة علشان تقصها أو تفكها.")
            }
            if (id.startsWith("node:")) {
                const n = Number(id.slice(5))
                if (h?.kind !== "part") return say("info", `دي نقطة توصيل ${nodeName(n)}. هات قطعة من الرف الأول.`)
                if (s.pending === null) {
                    setPending(n)
                    chemAudio.clink()
                    return
                }
                if (s.pending === n) return setPending(null)
                return place(s.pending, n)
            }
            if (id.startsWith("el:")) {
                const el = els.current.find((e) => e.id === id.slice(3))
                if (!el) return
                if (h?.kind === "cutter") return removeEl(el.id)
                if (h) return say("info", "إيدك مشغولة. رجّع اللي في إيدك (Q) الأول.")
                const k = PART[el.part].kind
                if (el.broken) return say("danger", `${PART[el.part].ar} محروق. هات القطاعة وشيله.`)
                if (k === "switch") {
                    el.closed = !el.closed
                    chemAudio.clink()
                    recompute()
                    return say("info", el.closed ? "قفلت المفتاح: الدايرة كده مقفولة والتيار ماشي." : "فتحت المفتاح: الدايرة اتفتحت والتيار وقف.")
                }
                if (k === "supply") return setDialog({ t: "supply", id: el.id, v: el.value })
                if (k === "rheostat") return setDialog({ t: "rheo", id: el.id, v: el.value })
                if (PART[el.part].device) return deviceInfo(el)
                const st = states.current[el.id]
                if (k === "resistor") return say("info", `${PART[el.part].ar}: عليها ${f2(Math.abs(st?.v ?? 0))} V وفيها ${fmtSI(Math.abs(st?.i ?? 0), "A")}، والقدرة ${f2(st?.p ?? 0, 3)} W من أقصى ${PART[el.part].rating} W.`, "P = I²R")
                if (k === "bulb") return say("info", `${PART[el.part].ar}: الجهد عليها ${f2(Math.abs(st?.v ?? 0))} V والقدرة ${f2(st?.p ?? 0)} W (المقررة ${PART[el.part].rating} W).`, "P = V I")
                if (k === "wire") return say("info", `سلك ${el.value} سم، مقاومته ${(wireR(el.value) * 1000).toFixed(2)} مللي أوم. علشان تقصه امسك القطاعة.`, "R = ρL/A")
                return deviceInfo(el)
            }
            if (id.startsWith("opt:")) {
                const k = id.slice(4) as OptKind
                if (h?.kind === "opt" && h.id === k) return setHeld(null)
                setHeld({ kind: "opt", id: k })
                setPending(null)
                chemAudio.clink()
                return say("info", `${OPT_PART[k].ar}: ${OPT_PART[k].tip} اضغط على مكان فاضي (دايرة زرقا) على طاولة البصريات.`, OPT_PART[k].formula || undefined)
            }
            if (id.startsWith("spot:")) {
                if (h?.kind !== "opt") return
                const [x, y] = SPOTS[Number(id.slice(5))]
                const src = h.id === "laser" || h.id === "white"
                const o: OptEl = { id: `o${nextId.current++}`, kind: h.id, x, y, angle: src ? 0 : h.id === "prism" ? 340 : 180, color: "red", on: true, beams: 1 }
                setOpt((a) => [...a, o])
                setHeld(null)
                chemAudio.clink()
                setPanel({ t: "opt", id: o.id })
                return
            }
            if (id.startsWith("optel:")) {
                if (h?.kind === "cutter") {
                    setOpt((a) => a.filter((o) => o.id !== id.slice(6)))
                    return chemAudio.clink()
                }
                return setPanel({ t: "opt", id: id.slice(6) })
            }
            if (id === "lights") {
                chemAudio.clink()
                setLightsOn(!s.lightsOn)
                return
            }
            if (id === "pendulum") {
                flags.current.add("pend_open")
                return setPanel({ t: "pend" })
            }
            if (id === "spring") {
                flags.current.add("spring_open")
                return setPanel({ t: "spring" })
            }
        },
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [say, recompute],
    )

    const onPutBack = useCallback(() => {
        setHeld(null)
        setPending(null)
    }, [])

    const startExperiment = (id: string) => {
        setExpId(id)
        doneRef.current = new Set()
        setDoneSteps([])
        const e = EXPERIMENTS.find((x) => x.id === id)!
        say("info", `${e.icon} ${e.ar}: ${e.intro}`)
    }

    const recordReading = () => {
        const v = els.current.find((e) => PART[e.part].kind === "voltmeter" && !e.broken)
        const a = els.current.find((e) => PART[e.part].kind === "ammeter" && !e.broken)
        if (!v || !a) return say("info", "علشان تسجل قراءة لازم يبقى فيه أميتر وفولتميتر شغالين في الدايرة.")
        const row = { v: states.current[v.id]?.v ?? 0, i: states.current[a.id]?.i ?? 0 }
        setLog((l) => [...l, row].slice(-8))
        chemAudio.clink()
        say("success", `سجلت: V = ${f2(row.v)} V ، I = ${fmtSI(row.i, "A")} ← V/I = ${Math.abs(row.i) > 1e-6 ? f2(row.v / row.i, 1) : "—"} Ω`)
    }

    // ---------------- prompt ----------------
    const prompt = (() => {
        if (!hover) return null
        const h = held
        if (hover.startsWith("part:")) {
            const p = PART[hover.slice(5)]
            if (h?.kind === "part" && h.id === p.id) return `رجّع ${p.ar}`
            return p.id === "wire" ? "قص سلك من البكرة" : `خد ${p.ar}`
        }
        if (hover === "tool:cutter") return h?.kind === "cutter" ? "رجّع القطاعة" : "خد القطاعة ✂️"
        if (hover.startsWith("node:")) {
            const n = Number(hover.slice(5))
            if (h?.kind !== "part") return `نقطة ${nodeName(n)}`
            if (pending === null) return `${PART[h.id].polar ? "الطرف الموجب (+)" : "الطرف الأول"} على ${nodeName(n)}`
            return pending === n ? "إلغاء" : `الطرف التاني على ${nodeName(n)}`
        }
        if (hover.startsWith("el:")) {
            const el = els.current.find((e) => e.id === hover.slice(3))
            if (!el) return null
            const p = PART[el.part]
            if (h?.kind === "cutter") return p.kind === "wire" ? "اقطع السلك" : `فك ${p.ar}`
            if (el.broken) return `${p.ar} (محروق)`
            if (p.kind === "switch") return el.closed ? "افتح المفتاح" : "اقفل المفتاح"
            if (p.kind === "supply") return `غيّر الجهد (${el.value.toFixed(1)} V)`
            if (p.kind === "rheostat") return `غيّر المقاومة (${el.value.toFixed(0)} Ω)`
            return p.ar
        }
        if (hover.startsWith("opt:")) return `خد ${OPT_PART[hover.slice(4)].ar}`
        if (hover.startsWith("spot:")) return "حطه هنا"
        if (hover.startsWith("optel:")) {
            const o = opt.find((x) => x.id === hover.slice(6))
            return o ? (h?.kind === "cutter" ? `شيل ${OPT_PART[o.kind].ar}` : `اضبط ${OPT_PART[o.kind].ar}`) : null
        }
        if (hover === "lights") return lightsOn ? "اطفي النور" : "ولّع النور"
        if (hover === "pendulum") return "البندول البسيط"
        if (hover === "spring") return "الزنبرك وقانون هوك"
        return null
    })()

    const heldLabel = held?.kind === "part" ? `${PART[held.id].ar}${held.len ? ` (${held.len} سم)` : ""}` : held?.kind === "opt" ? OPT_PART[held.id].ar : held?.kind === "cutter" ? "✂️ القطاعة" : null
    const paused = intro || !!dialog

    const meters = els.current.filter((e) => ["ammeter", "voltmeter", "galvanometer", "ohmmeter", "supply"].includes(PART[e.part].kind))
    const optHits = hits.hits.slice(0, 5)
    const panelOpt = panel?.t === "opt" ? opt.find((o) => o.id === panel.id) : undefined
    const setO = (patch: Partial<OptEl>) => {
        if (!panelOpt) return
        if (patch.angle !== undefined && panelOpt.kind === "mirror") flags.current.add("rotated_mirror")
        setOpt((a) => a.map((o) => (o.id === panelOpt.id ? { ...o, ...patch } : o)))
    }
    void version

    if (ok === false)
        return (
            <div className="flex-1 flex items-center justify-center p-6 text-center" dir="rtl">
                <p className="font-bold">جهازك مش بيدعم WebGL، فالمعمل ثلاثي الأبعاد مش هيشتغل عليه. جرّب متصفح Chrome أو جهاز تاني.</p>
            </div>
        )

    return (
        <div className="relative flex-1 w-full h-full overflow-hidden rounded-[1.8rem] bg-slate-200 select-none" dir="rtl">
            {ok && (
                <Canvas shadows={quality === "high"} dpr={quality === "high" ? [1, 1.75] : [0.8, 1]} camera={{ fov: 70, near: 0.03, far: 60, position: [0, 1.65, 1.2] }} gl={{ antialias: quality === "high" }} className="!absolute inset-0 touch-none">
                    <PhysScene
                        els={els.current}
                        states={states.current}
                        version={version}
                        opt={opt}
                        showNormals={showNormals}
                        held={held}
                        pending={pending}
                        lightsOn={lightsOn}
                        paused={paused}
                        input={input}
                        pend={pend}
                        spring={spring}
                        hover={hover}
                        onHover={setHover}
                        onInteract={onInteract}
                        onPutBack={onPutBack}
                        onTick={onTick}
                        quality={quality}
                    />
                </Canvas>
            )}

            {(input.current.locked || isTouch) && (
                <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
                    <div className={`w-3 h-3 rounded-full border-2 ${hover ? "border-emerald-400 bg-emerald-400/40 scale-150" : "border-white/90"} transition-transform shadow`} />
                </div>
            )}
            {prompt && !paused && (
                <div className="pointer-events-none absolute left-1/2 -translate-x-1/2 bottom-24 md:bottom-20 bg-slate-900/85 text-white text-sm md:text-base font-bold px-4 py-2 rounded-xl shadow-lg whitespace-nowrap">
                    <span className="bg-white text-slate-900 rounded-md px-1.5 py-0.5 text-xs ml-2">{isTouch ? "اضغط" : "E / كليك"}</span>
                    {prompt}
                </div>
            )}
            {heldLabel && !paused && (
                <div className="absolute left-1/2 -translate-x-1/2 bottom-3 flex items-center gap-2 bg-white/95 text-slate-900 text-sm font-bold px-3 py-1.5 rounded-xl shadow-lg z-10">
                    <span>
                        في إيدك: {heldLabel}
                        {pending !== null && ` ← الطرف الأول على ${nodeName(pending)}`}
                    </span>
                    <button onClick={onPutBack} className="bg-slate-900 text-white rounded-lg px-2 py-0.5 text-xs">
                        رجّعه {isTouch ? "" : "(Q)"}
                    </button>
                </div>
            )}

            {/* tools */}
            <div className="absolute top-3 left-3 flex flex-col gap-2 z-10">
                {!isTouch && (
                    <button onClick={() => input.current.requestLock?.()} className="bg-slate-900/90 text-white text-xs font-bold px-3 py-2 rounded-xl shadow hover:bg-slate-800">
                        🎮 وضع اللعبة (الماوس)
                    </button>
                )}
                <div className="flex gap-2 flex-wrap">
                    <button onClick={() => setMuted((m) => !m)} className="bg-white/95 text-slate-900 text-xs font-bold px-3 py-2 rounded-xl shadow">
                        {muted ? "🔇" : "🔊"}
                    </button>
                    <button onClick={() => setLightsOn((l) => !l)} className="bg-white/95 text-slate-900 text-xs font-bold px-3 py-2 rounded-xl shadow">
                        {lightsOn ? "🌙 اطفي النور" : "💡 ولّع النور"}
                    </button>
                    <button onClick={() => setQuality((q) => (q === "high" ? "low" : "high"))} className="bg-white/95 text-slate-900 text-xs font-bold px-3 py-2 rounded-xl shadow">
                        {quality === "high" ? "جودة عالية" : "جودة خفيفة"}
                    </button>
                    <button onClick={() => setIntro(true)} className="bg-white/95 text-slate-900 text-xs font-bold px-3 py-2 rounded-xl shadow">
                        ؟
                    </button>
                </div>
            </div>

            {/* guide */}
            <div className="absolute top-3 right-3 z-10 w-[min(340px,calc(100%-1.5rem))] max-h-[calc(100%-6rem)] flex flex-col gap-2">
                <div className="bg-white/95 backdrop-blur rounded-2xl shadow-xl border border-slate-200 overflow-hidden">
                    <button onClick={() => setGuideOpen((o) => !o)} className="w-full flex items-center justify-between gap-2 px-3 py-2 bg-indigo-600 text-white">
                        <span className="font-black text-sm">👨‍🔬 المرشد</span>
                        <span className="text-xs">{guideOpen ? "▲" : "▼"}</span>
                    </button>
                    {guideOpen && (
                        <div className="p-3 space-y-2 max-h-[42vh] overflow-y-auto">
                            <select value={expId} onChange={(e) => startExperiment(e.target.value)} className="w-full text-sm font-bold border border-slate-300 rounded-lg px-2 py-1.5 bg-white text-slate-900">
                                {EXPERIMENTS.map((e) => (
                                    <option key={e.id} value={e.id}>
                                        {e.icon} {e.ar}
                                    </option>
                                ))}
                            </select>
                            {exp.steps.length > 0 && (
                                <ol className="space-y-1">
                                    {exp.steps.map((st, i) => {
                                        const done = doneSteps.includes(i)
                                        const current = !done && exp.steps.findIndex((_, j) => !doneSteps.includes(j)) === i
                                        return (
                                            <li key={i} className={`text-xs leading-relaxed rounded-lg px-2 py-1 ${done ? "text-emerald-700 line-through opacity-70" : current ? "bg-indigo-50 text-indigo-950 font-bold border border-indigo-300" : "text-slate-500"}`}>
                                                {done ? "✓" : current ? "◀" : "•"} {st.ar}
                                            </li>
                                        )
                                    })}
                                </ol>
                            )}
                        </div>
                    )}
                </div>
                <div className="flex flex-col gap-1.5 overflow-y-auto">
                    {msgs.slice(0, 2).map((m, i) => (
                        <div key={m.id} className={`border rounded-xl px-3 py-2 text-xs leading-relaxed shadow ${KIND_STYLE[m.kind]} ${i > 0 ? "opacity-75" : ""}`}>
                            <span className="ml-1">{KIND_ICON[m.kind]}</span>
                            {m.text}
                            {m.eq && (
                                <div dir="ltr" className="mt-1 font-mono font-bold text-[13px] text-center bg-white/70 rounded-md py-0.5">
                                    {m.eq}
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            </div>

            {/* readouts */}
            {(meters.length > 0 || optHits.length > 0 || log.length > 0) && !panel && (
                <div className={`absolute left-3 z-10 ${isTouch ? "bottom-40" : "bottom-3"} w-[250px] bg-white/95 rounded-2xl shadow-xl border border-slate-200 text-slate-900 text-xs p-2.5 space-y-1.5 max-h-[45%] overflow-y-auto`}>
                    {meters.map((e) => {
                        const st = states.current[e.id]
                        const k = PART[e.part].kind
                        const val = e.broken ? "بايظ ❌" : k === "ammeter" ? fmtSI(st?.reading ?? 0, "A") : k === "voltmeter" ? fmtSI(st?.reading ?? 0, "V") : k === "galvanometer" ? `${((st?.reading ?? 0) * 1000).toFixed(3)} mA` : k === "ohmmeter" ? fmtSI(st?.reading ?? Infinity, "Ω") : `${e.value.toFixed(1)} V / ${Math.abs(st?.reading ?? 0).toFixed(2)} A${st?.limited ? " (CC)" : ""}`
                        return (
                            <div key={e.id} className={`flex justify-between gap-2 rounded-lg px-2 py-1 ${st?.over || e.broken ? "bg-red-100 text-red-800" : "bg-slate-100"}`}>
                                <span className="font-bold truncate">{PART[e.part].ar.split(" ")[0]}</span>
                                <b dir="ltr" className="font-mono">
                                    {val}
                                </b>
                            </div>
                        )
                    })}
                    {meters.some((e) => PART[e.part].kind === "voltmeter") && meters.some((e) => PART[e.part].kind === "ammeter") && (
                        <button onClick={recordReading} className="w-full bg-indigo-600 text-white font-bold rounded-lg py-1">
                            📋 سجّل القراءة
                        </button>
                    )}
                    {log.length > 0 && (
                        <table className="w-full text-center" dir="ltr">
                            <thead>
                                <tr className="text-slate-500">
                                    <th>V</th>
                                    <th>I</th>
                                    <th>V/I</th>
                                </tr>
                            </thead>
                            <tbody>
                                {log.map((r, i) => (
                                    <tr key={i} className="font-mono">
                                        <td>{f2(r.v)}</td>
                                        <td>{fmtSI(r.i, "A")}</td>
                                        <td>{Math.abs(r.i) > 1e-6 ? f2(r.v / r.i, 1) : "—"}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                    {optHits.length > 0 && (
                        <div className="space-y-0.5">
                            <div className="flex justify-between items-center">
                                <b>🔦 مسار الشعاع</b>
                                <label className="flex items-center gap-1 text-[11px]">
                                    <input type="checkbox" checked={showNormals} onChange={(e) => setShowNormals(e.target.checked)} /> العمود المقام
                                </label>
                            </div>
                            {optHits.map((h, i) => (
                                <div key={i} className={`rounded-lg px-2 py-0.5 ${h.tir ? "bg-amber-100" : "bg-slate-100"}`}>
                                    {h.kind}:{" "}
                                    <span dir="ltr" className="font-mono">
                                        θ₁={h.inc.toFixed(1)}° θ₂={h.out.toFixed(1)}°
                                    </span>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* optics / pendulum / spring panels */}
            {panel && (
                <div className={`absolute left-3 z-20 ${isTouch ? "bottom-40" : "bottom-3"} w-[280px] bg-white/97 rounded-2xl shadow-2xl border border-slate-200 text-slate-900 text-xs p-3 space-y-2`}>
                    <div className="flex justify-between items-center">
                        <b className="text-sm">{panel.t === "opt" ? (panelOpt ? OPT_PART[panelOpt.kind].ar : "") : panel.t === "pend" ? "⏱️ البندول البسيط" : "🌀 الزنبرك"}</b>
                        <button onClick={() => setPanel(null)} className="bg-slate-100 rounded-lg px-2 py-0.5 font-bold">
                            ✕
                        </button>
                    </div>
                    {panel.t === "opt" && panelOpt && (
                        <>
                            <div className="flex items-center gap-2">
                                <span className="font-bold">الزاوية</span>
                                <input type="range" min={0} max={359} value={panelOpt.angle} onChange={(e) => setO({ angle: Number(e.target.value) })} className="flex-1 accent-indigo-600" dir="ltr" />
                                <b dir="ltr" className="w-10 font-mono">
                                    {panelOpt.angle}°
                                </b>
                            </div>
                            <div className="flex gap-1" dir="ltr">
                                {[-15, -1, 1, 15].map((d) => (
                                    <button key={d} onClick={() => setO({ angle: (panelOpt.angle + d + 360) % 360 })} className="flex-1 bg-slate-100 rounded-lg py-1 font-bold">
                                        {d > 0 ? "+" : ""}
                                        {d}°
                                    </button>
                                ))}
                            </div>
                            {panelOpt.kind === "laser" && (
                                <div className="flex gap-1">
                                    {(["red", "green", "blue"] as const).map((c) => (
                                        <button key={c} onClick={() => setO({ color: c })} className={`flex-1 rounded-lg py-1 font-bold border-2 ${panelOpt.color === c ? "border-slate-900" : "border-transparent"} ${c === "red" ? "bg-red-500" : c === "green" ? "bg-green-500" : "bg-blue-500"} text-white`}>
                                            {c === "red" ? "أحمر" : c === "green" ? "أخضر" : "أزرق"}
                                        </button>
                                    ))}
                                    <button onClick={() => setO({ beams: (panelOpt.beams ?? 1) > 1 ? 1 : 3 })} className="flex-1 bg-slate-100 rounded-lg py-1 font-bold">
                                        {(panelOpt.beams ?? 1) > 1 ? "3 أشعة" : "شعاع واحد"}
                                    </button>
                                </div>
                            )}
                            {(panelOpt.kind === "laser" || panelOpt.kind === "white") && (
                                <button onClick={() => setO({ on: panelOpt.on === false })} className={`w-full rounded-lg py-1 font-bold ${panelOpt.on === false ? "bg-slate-200" : "bg-amber-400"}`}>
                                    {panelOpt.on === false ? "شغّل" : "اطفي"}
                                </button>
                            )}
                            <div className="text-[11px] text-slate-600 leading-relaxed">{OPT_PART[panelOpt.kind].tip}</div>
                            {OPT_PART[panelOpt.kind].formula && (
                                <div dir="ltr" className="font-mono font-bold text-center bg-slate-100 rounded-md py-0.5">
                                    {OPT_PART[panelOpt.kind].formula}
                                </div>
                            )}
                            {["block", "prism", "semi"].includes(panelOpt.kind) && <div className="text-[11px] text-slate-500">معامل انكسار الزجاج للأحمر n = {nGlass(0.65).toFixed(3)} ، والزاوية الحرجة {criticalAngle().toFixed(1)}°</div>}
                            <button
                                onClick={() => {
                                    setOpt((a) => a.filter((o) => o.id !== panelOpt.id))
                                    setHeld({ kind: "opt", id: panelOpt.kind })
                                    setPanel(null)
                                }}
                                className="w-full bg-slate-900 text-white rounded-lg py-1 font-bold"
                            >
                                شيله في إيدك (علشان تنقله)
                            </button>
                        </>
                    )}
                    {panel.t === "pend" && <PendulumPanel pend={pend} flags={flags.current} />}
                    {panel.t === "spring" && <SpringPanel spring={spring} />}
                </div>
            )}

            {isTouch && !paused && <TouchControls input={input} onAction={() => input.current.aimId && onInteract(input.current.aimId)} />}

            {/* dialogs */}
            {dialog && (
                <div className="absolute inset-0 z-30 bg-slate-950/50 flex items-center justify-center p-4">
                    <div className="bg-white text-slate-900 rounded-3xl shadow-2xl w-full max-w-sm p-5 space-y-4">
                        {dialog.t === "wire" && (
                            <>
                                <h3 className="text-xl font-black">✂️ قص سلك نحاس</h3>
                                <Slider label="الطول" unit="سم" min={5} max={80} step={1} value={dialog.len} onChange={(v) => setDialog({ ...dialog, len: v })} />
                                <div className="text-xs bg-sky-50 border border-sky-200 rounded-xl px-3 py-2">
                                    مقاومة السلك = ρL/A = {(wireR(dialog.len) * 1000).toFixed(2)} مللي أوم. المسافة بين نقطتين جنب بعض 10 سم.
                                </div>
                                <DialogButtons
                                    onOk={() => {
                                        setHeld({ kind: "part", id: "wire", len: dialog.len })
                                        setDialog(null)
                                        chemAudio.clink()
                                        say("info", `قصيت سلك ${dialog.len} سم. اضغط على نقطتين في اللوحة علشان توصّله.`)
                                    }}
                                    onCancel={() => setDialog(null)}
                                    ok="قص"
                                />
                            </>
                        )}
                        {(dialog.t === "supply" || dialog.t === "rheo") && (
                            <>
                                <h3 className="text-xl font-black">{dialog.t === "supply" ? "مصدر الجهد" : "الريوستات"}</h3>
                                <Slider label={dialog.t === "supply" ? "الجهد" : "المقاومة"} unit={dialog.t === "supply" ? "V" : "Ω"} min={dialog.t === "supply" ? 0 : 1} max={dialog.t === "supply" ? 12 : 100} step={dialog.t === "supply" ? 0.1 : 1} value={dialog.v} onChange={(v) => setDialog({ ...dialog, v })} />
                                <DialogButtons
                                    onOk={() => {
                                        const el = els.current.find((e) => e.id === dialog.id)
                                        if (el) el.value = dialog.v
                                        setDialog(null)
                                        recompute()
                                    }}
                                    onCancel={() => setDialog(null)}
                                    ok="تمام"
                                />
                            </>
                        )}
                    </div>
                </div>
            )}

            {intro && (
                <div className="absolute inset-0 z-30 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
                    <div className="bg-white text-slate-900 rounded-3xl shadow-2xl max-w-lg w-full p-5 md:p-6 space-y-4 max-h-full overflow-y-auto">
                        <h2 className="text-2xl font-black">⚛️ معمل الفيزياء</h2>
                        <p className="text-sm text-slate-600 leading-relaxed">اتحرك في المعمل، هات القطع من الرفوف ووصّل الدواير بنفسك، قيس بالأجهزة، وجرّب الليزر والمرايا والعدسات والبندول. كل حاجة ماشية بقوانين الفيزياء الحقيقية، يعني لو غلطت الجهاز هيتحرق.</p>
                        <div className="grid grid-cols-2 gap-2 text-sm">
                            {(isTouch
                                ? [
                                      ["🕹️", "الدايرة تحت: اتحرك"],
                                      ["👆", "اسحب بصباعك: بص حواليك"],
                                      ["✋", "اضغط على أي حاجة: استخدمها"],
                                      ["🔌", "للتوصيل: اضغط نقطتين"],
                                  ]
                                : [
                                      ["⌨️", "W A S D: اتحرك"],
                                      ["🖱️", "اسحب بالماوس: بص حواليك"],
                                      ["👆", "كليك أو E: خد / استخدم"],
                                      ["↩️", "Q: رجّع اللي في إيدك"],
                                      ["🔌", "للتوصيل: كليك على نقطتين"],
                                      ["🔍", "Z: قرّب الصورة"],
                                  ]
                            ).map(([i, t]) => (
                                <div key={t} className="bg-slate-100 rounded-xl px-3 py-2 font-semibold">
                                    {i} {t}
                                </div>
                            ))}
                        </div>
                        <div>
                            <div className="text-sm font-black mb-2">اختار تجربة:</div>
                            <div className="grid grid-cols-2 gap-2">
                                {EXPERIMENTS.map((e) => (
                                    <button
                                        key={e.id}
                                        onClick={() => {
                                            startExperiment(e.id)
                                            setIntro(false)
                                            chemAudio.ensure()
                                        }}
                                        className={`text-right text-sm font-bold rounded-xl px-3 py-2 border-2 transition ${expId === e.id ? "border-indigo-500 bg-indigo-50" : "border-slate-200 hover:border-indigo-400"}`}
                                    >
                                        {e.icon} {e.ar}
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}

function Slider({ label, unit, min, max, step, value, onChange }: { label: string; unit: string; min: number; max: number; step: number; value: number; onChange: (v: number) => void }) {
    return (
        <div>
            <div className="flex items-end justify-between mb-2">
                <span className="text-sm font-bold">{label}</span>
                <span className="text-3xl font-black text-indigo-700">
                    {value.toFixed(step < 1 ? 1 : 0)} <span className="text-base">{unit}</span>
                </span>
            </div>
            <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-indigo-600" dir="ltr" />
        </div>
    )
}

function DialogButtons({ onOk, onCancel, ok }: { onOk: () => void; onCancel: () => void; ok: string }) {
    useEffect(() => {
        const k = (e: KeyboardEvent) => {
            if (e.key === "Enter") onOk()
            if (e.key === "Escape") onCancel()
        }
        window.addEventListener("keydown", k)
        return () => window.removeEventListener("keydown", k)
    }, [onOk, onCancel])
    return (
        <div className="flex gap-2">
            <button onClick={onOk} className="flex-1 font-black rounded-xl py-2.5 text-white bg-indigo-600 hover:bg-indigo-700">
                {ok}
            </button>
            <button onClick={onCancel} className="px-4 font-bold rounded-xl py-2.5 bg-slate-100 hover:bg-slate-200">
                إلغاء
            </button>
        </div>
    )
}

function PendulumPanel({ pend, flags }: { pend: React.MutableRefObject<Pendulum>; flags: Set<string> }) {
    const p = pend.current
    const [L, setL] = useState(p.L)
    const [amp, setAmp] = useState(p.amp)
    const firstL = useRef(p.L)
    const Tth = 2 * Math.PI * Math.sqrt(L / 9.81)
    const Tm = p.count > 0 ? p.t / p.count : 0
    return (
        <>
            <Slider label="طول الخيط" unit="م" min={0.2} max={1.5} step={0.05} value={L} onChange={(v) => { setL(v); if (!p.running) p.L = v }} />
            <div className="flex items-center gap-2">
                <span className="font-bold">زاوية البداية</span>
                <input type="range" min={3} max={60} value={amp} onChange={(e) => setAmp(Number(e.target.value))} className="flex-1 accent-indigo-600" dir="ltr" />
                <b dir="ltr" className="font-mono w-8">
                    {amp}°
                </b>
            </div>
            <div className="flex gap-2">
                <button
                    onClick={() => {
                        p.L = L
                        p.amp = amp
                        p.theta = (amp * Math.PI) / 180
                        p.omega = 0
                        p.t = 0
                        p.count = 0
                        p.lastSign = -1
                        p.running = true
                        if (Math.abs(L - firstL.current) > 0.09) flags.add("pend_L2")
                        firstL.current = L
                    }}
                    className="flex-1 bg-indigo-600 text-white rounded-lg py-1.5 font-bold"
                >
                    ▶ شغّل + الساعة
                </button>
                <button
                    onClick={() => {
                        p.running = false
                        p.theta = 0
                        p.omega = 0
                    }}
                    className="px-3 bg-slate-100 rounded-lg font-bold"
                >
                    ⏹ وقف
                </button>
            </div>
            <div className="grid grid-cols-3 gap-1 text-center">
                <div className="bg-slate-100 rounded-lg py-1">
                    <div className="text-[10px] text-slate-500">الوقت</div>
                    <b className="font-mono">{p.t.toFixed(1)}s</b>
                </div>
                <div className="bg-slate-100 rounded-lg py-1">
                    <div className="text-[10px] text-slate-500">الذبذبات</div>
                    <b className="font-mono">{p.count}</b>
                </div>
                <div className="bg-slate-100 rounded-lg py-1">
                    <div className="text-[10px] text-slate-500">T المقاس</div>
                    <b className="font-mono">{Tm ? Tm.toFixed(2) + "s" : "—"}</b>
                </div>
            </div>
            <div className="text-[11px] leading-relaxed bg-sky-50 border border-sky-200 rounded-lg px-2 py-1">
                بالقانون: T = 2π√(L/g) = <b dir="ltr">{Tth.toFixed(2)} s</b>
                {Tm > 0 && (
                    <>
                        {" "}
                        ← g المحسوبة = 4π²L/T² = <b dir="ltr">{((4 * Math.PI * Math.PI * p.L) / (Tm * Tm)).toFixed(2)} m/s²</b>
                    </>
                )}
                {amp > 20 && <div className="text-amber-700 font-bold">الزاوية كبيرة! القانون ده مظبوط للزوايا الصغيرة بس (أقل من 15°)، فالزمن الحقيقي هيطلع أكبر شوية.</div>}
            </div>
        </>
    )
}

function SpringPanel({ spring }: { spring: React.MutableRefObject<Spring> }) {
    const s = spring.current
    const total = 0.05 + s.m
    const set = (m: number) => {
        s.m = Math.max(0, Math.min(0.5, Math.round(m * 100) / 100))
    }
    return (
        <>
            <div className="flex gap-1">
                <button onClick={() => set(s.m + 0.05)} className="flex-1 bg-indigo-600 text-white rounded-lg py-1.5 font-bold">
                    + علّق 50 جم
                </button>
                <button onClick={() => set(s.m - 0.05)} className="flex-1 bg-slate-100 rounded-lg py-1.5 font-bold">
                    − شيل 50 جم
                </button>
            </div>
            <div className="grid grid-cols-3 gap-1 text-center">
                <div className="bg-slate-100 rounded-lg py-1">
                    <div className="text-[10px] text-slate-500">الكتلة الكلية</div>
                    <b className="font-mono">{(total * 1000).toFixed(0)} g</b>
                </div>
                <div className="bg-slate-100 rounded-lg py-1">
                    <div className="text-[10px] text-slate-500">القوة W = mg</div>
                    <b className="font-mono">{(total * 9.81).toFixed(2)} N</b>
                </div>
                <div className="bg-slate-100 rounded-lg py-1">
                    <div className="text-[10px] text-slate-500">الاستطالة</div>
                    <b className="font-mono">{(s.x * 100).toFixed(1)} cm</b>
                </div>
            </div>
            <div className="text-[11px] bg-sky-50 border border-sky-200 rounded-lg px-2 py-1 leading-relaxed">
                الحامل نفسه 50 جم. بالقانون x = mg/k = <b dir="ltr">{((total * 9.81 * 100) / SPRING_K).toFixed(1)} cm</b> (لما الزنبرك يهدى). k = {SPRING_K} N/m
            </div>
        </>
    )
}

export default PhysicsLab
