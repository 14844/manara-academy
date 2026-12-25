// DC circuit engine: nodal analysis on a breadboard grid with real meter models and burn-out physics.

export const COLS = 7
export const ROWS = 4

export type PartKind = "wire" | "resistor" | "rheostat" | "bulb" | "cell" | "supply" | "switch" | "ammeter" | "voltmeter" | "galvanometer" | "ohmmeter"

export type Part = {
    id: string
    kind: PartKind
    ar: string
    value: number // Ω for resistors, V for sources, rated V for bulbs, cm for wire
    rating?: number // W for resistors/rheostat, W for bulbs
    device?: boolean // drawn as a box behind the board with leads
    polar?: boolean
    tip: string
    formula?: string
}

const COPPER_RHO = 1.7e-8 // Ω·m
const WIRE_AREA = 0.5e-6 // m² (0.5 mm²)
export const wireR = (cm: number) => (COPPER_RHO * (cm / 100)) / WIRE_AREA

export const PARTS: Part[] = [
    { id: "wire", kind: "wire", ar: "سلك نحاس", value: 20, tip: "سلك نحاس مقطعه 0.5 مم². مقاومته صغيرة جداً بس مش صفر: R = ρL/A.", formula: "R = ρ L / A" },
    { id: "r10", kind: "resistor", ar: "مقاومة 10 أوم", value: 10, rating: 0.5, tip: "مقاومة كربون 10Ω، أقصى قدرة 0.5 وات. لو القدرة زادت هتسخن وتتحرق.", formula: "P = I²R" },
    { id: "r47", kind: "resistor", ar: "مقاومة 47 أوم", value: 47, rating: 0.5, tip: "مقاومة 47Ω، أقصى قدرة 0.5 وات.", formula: "P = V²/R" },
    { id: "r100", kind: "resistor", ar: "مقاومة 100 أوم", value: 100, rating: 0.5, tip: "مقاومة 100Ω (بني-أسود-بني). أقصى قدرة 0.5 وات يعني أقصى جهد عليها حوالي 7 فولت.", formula: "V = IR" },
    { id: "r220", kind: "resistor", ar: "مقاومة 220 أوم", value: 220, rating: 0.5, tip: "مقاومة 220Ω (أحمر-أحمر-بني).", formula: "V = IR" },
    { id: "r470", kind: "resistor", ar: "مقاومة 470 أوم", value: 470, rating: 0.5, tip: "مقاومة 470Ω (أصفر-بنفسجي-بني).", formula: "V = IR" },
    { id: "r1k", kind: "resistor", ar: "مقاومة 1 كيلو أوم", value: 1000, rating: 0.5, tip: "مقاومة 1000Ω (بني-أسود-أحمر). مفيدة مع الجلفانومتر علشان تحدد التيار.", formula: "V = IR" },
    { id: "rheo", kind: "rheostat", ar: "ريوستات (مقاومة متغيرة)", value: 50, rating: 25, tip: "ريوستات من 0 لـ 100Ω. اضغط عليه وهو في الدايرة علشان تغير المقاومة.", formula: "R متغيرة" },
    { id: "b25", kind: "bulb", ar: "لمبة 2.5 فولت", value: 2.5, rating: 0.75, tip: "لمبة 2.5V / 0.3A. لو الجهد عليها زاد كتير الفتيلة هتتقطع.", formula: "P = VI" },
    { id: "b6", kind: "bulb", ar: "لمبة 6 فولت", value: 6, rating: 3, tip: "لمبة 6V / 0.5A.", formula: "R = V²/P" },
    { id: "cell", kind: "cell", ar: "عمود جاف 1.5 فولت", value: 1.5, polar: true, tip: "عمود 1.5V ومقاومته الداخلية 0.5Ω. أول طرف تختاره هو الموجب (+).", formula: "V = ε − Ir" },
    { id: "switch", kind: "switch", ar: "مفتاح", value: 0, tip: "مفتاح: اضغط عليه وهو في الدايرة علشان تفتحه أو تقفله." },
    { id: "supply", kind: "supply", ar: "مصدر جهد متغير 0–12 فولت", value: 3, device: true, polar: true, tip: "مصدر جهد مستمر من 0 لـ 12V، فيه حماية: أقصى تيار 3A. أول طرف تختاره هو الموجب (الأحمر). اضغط عليه علشان تغيّر الجهد.", formula: "V = ε − Ir" },
    { id: "ammeter", kind: "ammeter", ar: "أميتر 0–3 أمبير", value: 0, device: true, polar: true, tip: "الأميتر بيتوصل على التوالي، ومقاومته صغيرة جداً (0.05Ω). لو وصلته توازي على المصدر هيحصل قصر والفيوز يضرب. الطرف الأحمر (+) ناحية موجب المصدر.", formula: "Rs = Ig·Rg / (I − Ig)" },
    { id: "voltmeter", kind: "voltmeter", ar: "فولتميتر 0–15 فولت", value: 0, device: true, polar: true, tip: "الفولتميتر بيتوصل على التوازي، ومقاومته كبيرة جداً (150kΩ) علشان مياخدش تيار. لو وصلته توالي اللمبة مش هتنور.", formula: "Rm = V/Ig − Rg" },
    { id: "galvanometer", kind: "galvanometer", ar: "جلفانومتر حساس", value: 0, device: true, polar: true, tip: "جهاز حساس جداً: أقصى تيار 1mA ومقاومته 100Ω، والمؤشر صفره في النص. أي تيار أكبر من 10 أضعاف ده هيحرق الملف! لازم مقاومة كبيرة معاه.", formula: "Ig = 1 mA ، Rg = 100 Ω" },
    { id: "ohmmeter", kind: "ohmmeter", ar: "أوميتر", value: 0, device: true, tip: "الأوميتر جواه بطارية 1.5V ومقاومة 1500Ω. بيقيس المقاومة والدايرة مفصولة عن أي مصدر، غير كده القراءة هتبقى غلط وممكن يبوظ.", formula: "Rx = Vb / I − Rin" },
]
export const PART: Record<string, Part> = Object.fromEntries(PARTS.map((p) => [p.id, p]))

export type El = {
    id: string
    part: string
    p: number // positive / first terminal node
    n: number
    value: number // Ω, V or cm
    closed?: boolean
    broken?: boolean
    heat: number
}

export type ElState = { v: number; i: number; p: number; reading?: number; frac?: number; over?: boolean; reversed?: boolean; bright?: number; limited?: boolean; live?: boolean }

const SPEC = {
    ammeter: { r: 0.05, fs: 3, fuse: 3.6 },
    voltmeter: { r: 150_000, fs: 15, kill: 22 },
    galvanometer: { r: 100, fs: 0.001, kill: 0.01, warm: 0.0025 },
    ohmmeter: { v: 1.5, r: 1500 },
    cell: { r: 0.5 },
    supply: { r: 0.05, limit: 3 },
}

export type Event = { type: "burn"; id: string; why: string } | { type: "warn"; id: string; why: string } | { type: "fuse"; id: string } | { type: "limit"; id: string }

/** linear system solver (Gaussian elimination with partial pivoting) */
function solve(A: number[][], b: number[]) {
    const n = b.length
    for (let c = 0; c < n; c++) {
        let piv = c
        for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r
        ;[A[c], A[piv]] = [A[piv], A[c]]
        ;[b[c], b[piv]] = [b[piv], b[c]]
        const d = A[c][c] || 1e-18
        for (let r = c + 1; r < n; r++) {
            const f = A[r][c] / d
            if (!f) continue
            for (let k = c; k < n; k++) A[r][k] -= f * A[c][k]
            b[r] -= f * b[c]
        }
    }
    const x = new Array(n).fill(0)
    for (let r = n - 1; r >= 0; r--) {
        let s = b[r]
        for (let k = r + 1; k < n; k++) s -= A[r][k] * x[k]
        x[r] = s / (A[r][r] || 1e-18)
    }
    return x
}

/** Resistance / Norton source model for each element. */
function model(e: El, limited: Set<string>): { g: number; j: number } | null {
    if (e.broken) return null
    const k = PART[e.part].kind
    switch (k) {
        case "wire":
            return { g: 1 / Math.max(1e-4, wireR(e.value)), j: 0 }
        case "resistor":
        case "rheostat":
            return { g: 1 / Math.max(0.05, e.value), j: 0 }
        case "bulb": {
            const pr = PART[e.part]
            return { g: pr.rating! / (pr.value * pr.value), j: 0 }
        }
        case "switch":
            return e.closed ? { g: 1 / 0.01, j: 0 } : null
        case "ammeter":
            return { g: 1 / SPEC.ammeter.r, j: 0 }
        case "voltmeter":
            return { g: 1 / SPEC.voltmeter.r, j: 0 }
        case "galvanometer":
            return { g: 1 / SPEC.galvanometer.r, j: 0 }
        case "cell":
            return { g: 1 / SPEC.cell.r, j: e.value / SPEC.cell.r }
        case "ohmmeter":
            return { g: 1 / SPEC.ohmmeter.r, j: SPEC.ohmmeter.v / SPEC.ohmmeter.r }
        case "supply":
            if (limited.has(e.id)) return { g: 1e-6, j: SPEC.supply.limit }
            return { g: 1 / SPEC.supply.r, j: e.value / SPEC.supply.r }
    }
}

export function nodeCount() {
    return COLS * ROWS
}

/** connected components (by element terminals) used to detect "live" circuits for the ohmmeter */
function groups(els: El[]) {
    const parent = Array.from({ length: nodeCount() }, (_, i) => i)
    const find = (x: number): number => (parent[x] === x ? x : (parent[x] = find(parent[x])))
    for (const e of els) if (!e.broken && !(PART[e.part].kind === "switch" && !e.closed)) parent[find(e.p)] = find(e.n)
    return find
}

export function analyze(els: El[]): { states: Record<string, ElState>; events: Event[] } {
    const events: Event[] = []
    const limited = new Set<string>()
    let states: Record<string, ElState> = {}
    for (let pass = 0; pass < 6; pass++) {
        const N = nodeCount()
        const A = Array.from({ length: N }, () => new Array(N).fill(0))
        const b = new Array(N).fill(0)
        for (let i = 0; i < N; i++) A[i][i] += 1e-9 // leak to ground keeps the matrix regular
        const models: Record<string, { g: number; j: number } | null> = {}
        for (const e of els) {
            const m = model(e, limited)
            models[e.id] = m
            if (!m || e.p === e.n) continue
            A[e.p][e.p] += m.g
            A[e.n][e.n] += m.g
            A[e.p][e.n] -= m.g
            A[e.n][e.p] -= m.g
            // Norton source pushes current out of the positive terminal into the circuit
            b[e.p] += m.j
            b[e.n] -= m.j
        }
        const v = solve(A, b)
        states = {}
        let changed = false
        for (const e of els) {
            const m = models[e.id]
            const vd = v[e.p] - v[e.n]
            // i = current flowing through the element from p to n (outside view: into p)
            let i = 0
            if (m) i = vd * m.g - m.j
            const st: ElState = { v: vd, i, p: Math.abs(vd * i) }
            const k = PART[e.part].kind
            if (k === "supply" && m && -i > SPEC.supply.limit * 1.001 && !limited.has(e.id)) {
                limited.add(e.id)
                changed = true
                events.push({ type: "limit", id: e.id })
            } else if (k === "supply" && limited.has(e.id) && vd > e.value) {
                // load got lighter (or opened): back to constant-voltage mode
                limited.delete(e.id)
                changed = true
            }
            if (k === "supply" || k === "cell") st.p = Math.abs(vd * i)
            states[e.id] = st
        }
        // the supply reacts (current limit) before anything else can burn
        if (changed) continue
        // instantaneous destruction
        for (const e of els) {
            if (e.broken) continue
            const st = states[e.id]
            const k = PART[e.part].kind
            if (k === "ammeter" && Math.abs(st.i) > SPEC.ammeter.fuse) {
                e.broken = true
                changed = true
                events.push({ type: "fuse", id: e.id })
            } else if (k === "galvanometer" && Math.abs(st.i) > SPEC.galvanometer.kill) {
                e.broken = true
                changed = true
                events.push({ type: "burn", id: e.id, why: `مرّ فيه ${(Math.abs(st.i) * 1000).toFixed(1)} mA وده أكتر من 10 أضعاف أقصى تيار (1 mA). الملف الرفيع اتحرق!` })
            } else if (k === "voltmeter" && Math.abs(st.v) > SPEC.voltmeter.kill) {
                e.broken = true
                changed = true
                events.push({ type: "burn", id: e.id, why: "الجهد أكبر بكتير من مدى الجهاز." })
            } else if (k === "bulb" && st.p > PART[e.part].rating! * 4) {
                e.broken = true
                changed = true
                events.push({ type: "burn", id: e.id, why: `الجهد عليها ${Math.abs(st.v).toFixed(1)}V وهي مصممة لـ ${PART[e.part].value}V. الفتيلة اتقطعت.` })
            } else if ((k === "resistor" || k === "rheostat") && st.p > PART[e.part].rating! * 8) {
                e.broken = true
                changed = true
                events.push({ type: "burn", id: e.id, why: `القدرة ${st.p.toFixed(1)}W وأقصاها ${PART[e.part].rating}W. المقاومة ولّعت!` })
            }
        }
        if (!changed) break
    }

    // readings
    const find = groups(els)
    const liveRoots = new Set<number>()
    for (const e of els) {
        const k = PART[e.part].kind
        if (e.broken) continue
        if ((k === "supply" && e.value > 0.01) || k === "cell") liveRoots.add(find(e.p))
    }
    for (const e of els) {
        const st = states[e.id]
        if (!st) continue
        const k = PART[e.part].kind
        if (e.broken) {
            st.reading = 0
            st.frac = k === "galvanometer" ? 0 : -0.02
            continue
        }
        if (k === "ammeter") {
            st.reading = st.i
            st.frac = st.i / SPEC.ammeter.fs
        } else if (k === "voltmeter") {
            st.reading = st.v
            st.frac = st.v / SPEC.voltmeter.fs
        } else if (k === "galvanometer") {
            st.reading = st.i
            st.frac = st.i / SPEC.galvanometer.fs
        } else if (k === "ohmmeter") {
            const cur = -st.i // current leaving the + terminal
            st.live = liveRoots.has(find(e.p))
            st.reading = cur < 1e-7 ? Infinity : Math.max(0, SPEC.ohmmeter.v / cur - SPEC.ohmmeter.r)
            st.frac = cur <= 0 ? 0 : Math.min(1.05, cur / (SPEC.ohmmeter.v / SPEC.ohmmeter.r))
        } else if (k === "bulb") {
            st.bright = Math.min(1.6, Math.pow(st.p / PART[e.part].rating!, 0.8))
        } else if (k === "supply") {
            st.limited = limited.has(e.id)
            st.reading = -st.i
        }
        if (st.frac !== undefined) {
            st.over = Math.abs(st.frac) > 1
            st.reversed = k !== "galvanometer" && k !== "ohmmeter" && st.frac < -0.02
        }
    }
    return { states, events }
}

/** slow heating: resistors and galvanometer above rating overheat and burn after a few seconds */
export function heatStep(els: El[], states: Record<string, ElState>, dt: number): Event[] {
    const ev: Event[] = []
    for (const e of els) {
        if (e.broken) continue
        const st = states[e.id]
        if (!st) continue
        const k = PART[e.part].kind
        let over = 0
        if (k === "resistor" || k === "rheostat") over = st.p / PART[e.part].rating! - 1
        else if (k === "bulb") over = st.p / PART[e.part].rating! - 1.8
        else if (k === "galvanometer") over = Math.abs(st.i) / SPEC.galvanometer.warm - 1
        else if (k === "cell") over = Math.abs(st.i) / 1.5 - 1
        const before = e.heat
        if (over > 0) e.heat += over * dt
        else e.heat = Math.max(0, e.heat - dt * 0.3)
        if (before < 0.8 && e.heat >= 0.8 && k !== "cell") ev.push({ type: "warn", id: e.id, why: "بتسخن وطالع منها ريحة حرق! قلل الجهد أو زوّد المقاومة بسرعة." })
        if (before < 0.8 && e.heat >= 0.8 && k === "cell") ev.push({ type: "warn", id: e.id, why: "العمود بيسخن جداً: فيه قصر (Short circuit)! البطارية هتفضى وممكن تسرّب." })
        if (e.heat > 3 && k !== "cell") {
            e.broken = true
            ev.push({ type: "burn", id: e.id, why: k === "galvanometer" ? "التيار كان أكبر من المسموح لمدة طويلة فالملف اتحرق." : "فضلت سخنة فوق قدرتها لحد ما اتحرقت." })
        }
    }
    return ev
}

/** resistor colour bands */
const BAND = ["#111111", "#7a4a1d", "#d32f2f", "#f57c00", "#fbc02d", "#2e7d32", "#1565c0", "#7b1fa2", "#9e9e9e", "#fafafa"]
export function bands(ohm: number) {
    const e = Math.floor(Math.log10(ohm)) - 1
    const sig = Math.round(ohm / Math.pow(10, e))
    const d1 = Math.floor(sig / 10)
    const d2 = sig % 10
    return [BAND[d1], BAND[d2], BAND[Math.max(0, e)], "#c9a227"]
}

export function fmtSI(x: number, unit: string) {
    if (!isFinite(x)) return "∞ " + unit
    const a = Math.abs(x)
    if (a >= 1000 && unit === "Ω") return (x / 1000).toFixed(2) + " k" + unit
    if (a < 1 && a >= 0.001 && unit === "A") return (x * 1000).toFixed(2) + " m" + unit
    if (a < 0.001 && a > 0 && unit === "A") return (x * 1e6).toFixed(0) + " µ" + unit
    return x.toFixed(a < 10 ? 2 : 1) + " " + unit
}
