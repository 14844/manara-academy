// 2D ray tracer for the optical table: reflection, Snell refraction with Fresnel/TIR, thin lenses, spherical mirrors, dispersion.

export type OptKind = "laser" | "white" | "mirror" | "concave" | "convex" | "lensConv" | "lensDiv" | "block" | "prism" | "semi" | "screen"

export type OptPart = { id: OptKind; ar: string; tip: string; formula: string }
export const OPT_PARTS: OptPart[] = [
    { id: "laser", ar: "ليزر", tip: "مصدر ليزر: شعاع ضيق بلون واحد. اضغط عليه بعد ما تحطه علشان تلفه أو تغير لونه.", formula: "λ أحمر 650nm ، أخضر 532nm ، أزرق 450nm" },
    { id: "white", ar: "مصدر ضوء أبيض", tip: "ضوء أبيض فيه كل الألوان، استخدمه مع المنشور علشان تشوف الطيف.", formula: "n = A + B/λ²" },
    { id: "mirror", ar: "مرآة مستوية", tip: "زاوية السقوط = زاوية الانعكاس، والاتنين بيتقاسوا من العمود المقام.", formula: "θi = θr" },
    { id: "concave", ar: "مرآة مقعرة (f = 20 سم)", tip: "بتجمع الأشعة الموازية للمحور في البؤرة. البعد البؤري نص نصف القطر.", formula: "f = R/2 ، 1/f = 1/u + 1/v" },
    { id: "convex", ar: "مرآة محدبة (f = −20 سم)", tip: "بتفرّق الأشعة كأنها جاية من بؤرة وهمية ورا المرآة.", formula: "f = −R/2" },
    { id: "lensConv", ar: "عدسة محدبة (f = 20 سم)", tip: "عدسة لامّة: الأشعة الموازية للمحور بتتجمع في البؤرة.", formula: "1/f = 1/u + 1/v ، m = v/u" },
    { id: "lensDiv", ar: "عدسة مقعرة (f = −20 سم)", tip: "عدسة مفرّقة: الأشعة بتنفرد كأنها خارجة من البؤرة.", formula: "1/f = 1/u + 1/v" },
    { id: "block", ar: "متوازي مستطيلات زجاج", tip: "الشعاع بينكسر لما يدخل ويرجع لنفس اتجاهه بعد ما يطلع بس مزاح.", formula: "n₁ sinθ₁ = n₂ sinθ₂" },
    { id: "prism", ar: "منشور زجاجي", tip: "المنشور بيكسر الضوء مرتين، والضوء الأبيض بيتحلل لألوان لأن n بتختلف مع الطول الموجي.", formula: "n = sin((A+Dm)/2) / sin(A/2)" },
    { id: "semi", ar: "نصف أسطوانة زجاج", tip: "وجّه الشعاع ناحية المركز من الناحية المدورة، وكبّر الزاوية لحد ما يحصل انعكاس كلي.", formula: "sin θc = 1/n" },
    { id: "screen", ar: "حاجز / شاشة", tip: "شاشة بيضا علشان تشوف مكان وصول الشعاع (البؤرة مثلاً).", formula: "" },
]
export const OPT_PART: Record<string, OptPart> = Object.fromEntries(OPT_PARTS.map((p) => [p.id, p]))

export type OptEl = { id: string; kind: OptKind; x: number; y: number; angle: number; color?: "red" | "green" | "blue"; on?: boolean; beams?: number }

export const TABLE = { w: 1.7, h: 1.0 } // metres (local x, local y)
export const F = 0.2 // focal length magnitude used for mirrors & lenses
const MIRROR_L = 0.16
const APERTURE = 0.16

const LAMBDA: Record<string, number> = { red: 0.65, green: 0.532, blue: 0.45 }
const WHITE: { nm: number; rgb: string }[] = [
    { nm: 0.68, rgb: "#ff2a2a" },
    { nm: 0.62, rgb: "#ff8c1a" },
    { nm: 0.58, rgb: "#ffe81a" },
    { nm: 0.53, rgb: "#2aff4a" },
    { nm: 0.49, rgb: "#1ad9ff" },
    { nm: 0.45, rgb: "#2a5bff" },
    { nm: 0.41, rgb: "#9a2aff" },
]
export const LASER_RGB: Record<string, string> = { red: "#ff2020", green: "#20ff40", blue: "#3050ff" }
/** crown glass, Cauchy (λ in µm) — exaggerated B so the spectrum is visible on a table */
export const nGlass = (um: number) => 1.5 + 0.012 / (um * um)

type V = [number, number]
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1]]
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1]]
const mul = (a: V, s: number): V => [a[0] * s, a[1] * s]
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1]
const norm = (a: V): V => {
    const l = Math.hypot(a[0], a[1]) || 1
    return [a[0] / l, a[1] / l]
}
const rad = (d: number) => (d * Math.PI) / 180
const deg = (r: number) => (r * 180) / Math.PI

type Surf =
    | { t: "seg"; a: V; b: V; kind: "mirror" | "absorb" | "refract" | "lens" | "screen"; owner: string; out?: V; focal?: number; center?: V; axis?: V }
    | { t: "arc"; c: V; r: number; axis: V; cosHalf: number; kind: "mirrorIn" | "mirrorOut" | "refract"; owner: string }

export type Hit = { owner: string; kind: string; inc: number; out: number; n1?: number; n2?: number; tir?: boolean }
export type Seg = { a: V; b: V; color: string; alpha: number }
export type TraceResult = { segs: Seg[]; hits: Hit[]; spots: { p: V; color: string }[]; normals: { p: V; n: V }[]; owners: Record<string, number> }

/** geometry of each element in table coordinates */
function surfaces(e: OptEl): Surf[] {
    const f: V = [Math.cos(rad(e.angle)), Math.sin(rad(e.angle))]
    const t: V = [-f[1], f[0]]
    const P: V = [e.x, e.y]
    const id = e.id
    type SegSurf = Extract<Surf, { t: "seg" }>
    const segAlong = (len: number, kind: SegSurf["kind"]): SegSurf => ({ t: "seg", a: add(P, mul(t, -len / 2)), b: add(P, mul(t, len / 2)), kind, owner: id, center: P, axis: f })
    switch (e.kind) {
        case "mirror": {
            // reflective front, absorbing back (slightly behind)
            const back = mul(f, -0.004)
            return [segAlong(MIRROR_L, "mirror"), { ...segAlong(MIRROR_L, "absorb"), a: add(add(P, mul(t, -MIRROR_L / 2)), back), b: add(add(P, mul(t, MIRROR_L / 2)), back) }]
        }
        case "concave":
            return [{ t: "arc", c: add(P, mul(f, 2 * F)), r: 2 * F, axis: mul(f, -1), cosHalf: Math.cos(Math.asin(APERTURE / 2 / (2 * F))), kind: "mirrorIn", owner: id }]
        case "convex":
            return [{ t: "arc", c: add(P, mul(f, -2 * F)), r: 2 * F, axis: f, cosHalf: Math.cos(Math.asin(APERTURE / 2 / (2 * F))), kind: "mirrorOut", owner: id }]
        case "lensConv":
        case "lensDiv":
            return [{ ...segAlong(APERTURE, "lens"), focal: e.kind === "lensConv" ? F : -F }]
        case "screen":
            return [segAlong(0.2, "screen")]
        case "block":
        case "prism": {
            let pts: V[]
            if (e.kind === "block") {
                const hw = 0.08
                const hh = 0.05
                pts = [
                    [-hw, -hh],
                    [hw, -hh],
                    [hw, hh],
                    [-hw, hh],
                ]
            } else {
                const s = 0.14
                const r = s / Math.sqrt(3)
                pts = [0, 120, 240].map((a) => [Math.cos(rad(a + 90)) * r, Math.sin(rad(a + 90)) * r] as V)
            }
            // local (along f, along t) → world; keep CCW order
            const W = pts.map((q) => add(P, add(mul(f, q[0]), mul(t, q[1]))))
            return W.map((a, i) => {
                const b = W[(i + 1) % W.length]
                const d = norm(sub(b, a))
                return { t: "seg" as const, a, b, kind: "refract" as const, owner: id, out: [d[1], -d[0]] as V }
            })
        }
        case "semi": {
            const R = 0.09
            const a = add(P, mul(t, R))
            const b = add(P, mul(t, -R))
            // flat face, outward normal = -f
            return [
                { t: "seg", a, b, kind: "refract", owner: id, out: mul(f, -1) },
                { t: "arc", c: P, r: R, axis: f, cosHalf: 0, kind: "refract", owner: id },
            ]
        }
        default:
            return []
    }
}

function intersect(o: V, d: V, s: Surf): { tt: number; p: V; n: V } | null {
    if (s.t === "seg") {
        const e = sub(s.b, s.a)
        const den = d[0] * e[1] - d[1] * e[0]
        if (Math.abs(den) < 1e-12) return null
        const w = sub(s.a, o)
        const tt = (w[0] * e[1] - w[1] * e[0]) / den
        const u = (w[0] * d[1] - w[1] * d[0]) / den
        if (tt < 1e-6 || u < 0 || u > 1) return null
        const p = add(o, mul(d, tt))
        const ne = norm(e)
        return { tt, p, n: s.out ?? [ne[1], -ne[0]] }
    }
    const oc = sub(o, s.c)
    const bq = dot(oc, d)
    const cq = dot(oc, oc) - s.r * s.r
    const disc = bq * bq - cq
    if (disc < 0) return null
    const sq = Math.sqrt(disc)
    for (const tt of [-bq - sq, -bq + sq]) {
        if (tt < 1e-6) continue
        const p = add(o, mul(d, tt))
        const rn = mul(sub(p, s.c), 1 / s.r)
        if (dot(rn, s.axis) >= s.cosHalf - 1e-9) return { tt, p, n: rn }
    }
    return null
}

export function trace(els: OptEl[]): TraceResult {
    const surfs = els.flatMap(surfaces)
    const res: TraceResult = { segs: [], hits: [], spots: [], normals: [], owners: {} }
    type Ray = { o: V; d: V; color: string; um: number; I: number; depth: number; inside: string | null; main: boolean }
    const stack: Ray[] = []
    for (const e of els) {
        if (e.on === false) continue
        const d: V = [Math.cos(rad(e.angle)), Math.sin(rad(e.angle))]
        const o = add([e.x, e.y], mul(d, 0.07))
        if (e.kind === "laser") {
            const c = e.color ?? "red"
            const offs = (e.beams ?? 1) > 1 ? [0, -0.035, 0.035] : [0]
            const t: V = [-d[1], d[0]]
            offs.forEach((k, i) => stack.push({ o: add(o, mul(t, k)), d, color: LASER_RGB[c], um: LAMBDA[c], I: 1, depth: 0, inside: null, main: i === 0 }))
        } else if (e.kind === "white") {
            WHITE.forEach((w, i) => stack.push({ o, d, color: w.rgb, um: w.nm, I: 0.9, depth: 0, inside: null, main: i === 3 }))
        }
    }
    const hw = TABLE.w / 2
    const hh = TABLE.h / 2
    let guard = 0
    while (stack.length && guard++ < 400) {
        const r = stack.pop()!
        let best: { tt: number; p: V; n: V; s: Surf } | null = null
        for (const s of surfs) {
            const h = intersect(r.o, r.d, s)
            if (h && (!best || h.tt < best.tt)) best = { ...h, s }
        }
        // table edge
        let edgeT = Infinity
        for (const [axis, lim] of [[0, hw], [0, -hw], [1, hh], [1, -hh]] as [0 | 1, number][]) {
            if (Math.abs(r.d[axis]) < 1e-9) continue
            const tt = (lim - r.o[axis]) / r.d[axis]
            if (tt > 1e-6 && tt < edgeT) edgeT = tt
        }
        if (!best || best.tt > edgeT) {
            res.segs.push({ a: r.o, b: add(r.o, mul(r.d, edgeT)), color: r.color, alpha: r.I })
            continue
        }
        const { p, s } = best
        res.segs.push({ a: r.o, b: p, color: r.color, alpha: r.I })
        if (r.I > 0.3) res.owners[s.owner] = (res.owners[s.owner] ?? 0) + 1
        if (r.depth > 14) continue
        let n = best.n
        const incAngle = (nn: V) => deg(Math.acos(Math.min(1, Math.abs(dot(r.d, nn)))))
        const reflect = (nn: V): V => sub(r.d, mul(nn, 2 * dot(r.d, nn)))
        const push = (d: V, I: number, inside: string | null, main: boolean) => {
            if (I < 0.03) return
            stack.push({ o: add(p, mul(d, 1e-5)), d: norm(d), color: r.color, um: r.um, I, depth: r.depth + 1, inside, main })
        }
        const record = (h: Hit) => {
            if (r.main && res.hits.length < 8) {
                res.hits.push(h)
                res.normals.push({ p, n })
            }
        }
        if (s.t === "seg" && (s.kind === "absorb" || s.kind === "screen")) {
            if (s.kind === "screen") res.spots.push({ p, color: r.color })
            continue
        }
        if (s.t === "seg" && s.kind === "mirror") {
            if (dot(r.d, n) > 0) n = mul(n, -1)
            const out = reflect(n)
            record({ owner: s.owner, kind: "انعكاس (مرآة مستوية)", inc: incAngle(n), out: incAngle(n) })
            push(out, r.I * 0.95, r.inside, r.main)
            continue
        }
        if (s.t === "arc" && (s.kind === "mirrorIn" || s.kind === "mirrorOut")) {
            const fromInside = dot(r.d, n) > 0
            if ((s.kind === "mirrorIn") !== fromInside) continue // back side absorbs
            const nn = fromInside ? mul(n, -1) : n
            record({ owner: s.owner, kind: s.kind === "mirrorIn" ? "انعكاس (مرآة مقعرة)" : "انعكاس (مرآة محدبة)", inc: incAngle(nn), out: incAngle(nn) })
            n = nn
            push(reflect(nn), r.I * 0.95, r.inside, r.main)
            continue
        }
        if (s.t === "seg" && s.kind === "lens") {
            const axis = s.axis!
            const tvec: V = [-axis[1], axis[0]]
            const a = dot(r.d, axis)
            const bcomp = dot(r.d, tvec)
            const sg = a >= 0 ? 1 : -1
            const h = dot(sub(p, s.center!), tvec)
            const slope = bcomp / Math.max(1e-6, Math.abs(a)) - h / s.focal!
            const out = norm(add(mul(axis, sg), mul(tvec, slope)))
            n = mul(axis, -sg)
            record({ owner: s.owner, kind: s.focal! > 0 ? "انكسار (عدسة محدبة)" : "انكسار (عدسة مقعرة)", inc: incAngle(axis), out: deg(Math.acos(Math.min(1, Math.abs(dot(out, axis))))) })
            push(out, r.I * 0.92, r.inside, r.main)
            continue
        }
        // refraction at glass surface
        const entering = dot(r.d, n) < 0
        const nGl = nGlass(r.um)
        const n1 = entering ? 1 : nGl
        const n2 = entering ? nGl : 1
        const nn = entering ? n : mul(n, -1) // normal facing against the ray
        const cosi = -dot(nn, r.d)
        const eta = n1 / n2
        const k = 1 - eta * eta * (1 - cosi * cosi)
        const thI = deg(Math.acos(Math.min(1, cosi)))
        n = nn
        if (k < 0) {
            record({ owner: s.owner, kind: "انعكاس كلي داخلي", inc: thI, out: thI, n1, n2, tir: true })
            push(reflect(nn), r.I, r.inside, r.main)
            continue
        }
        const tdir = add(mul(r.d, eta), mul(nn, eta * cosi - Math.sqrt(k)))
        const thT = deg(Math.acos(Math.min(1, -dot(norm(tdir), nn))))
        // Schlick reflectance
        const r0 = ((n1 - n2) / (n1 + n2)) ** 2
        const cosx = n1 > n2 ? Math.sqrt(Math.max(0, k)) : cosi
        const R = r0 + (1 - r0) * Math.pow(1 - cosx, 5)
        record({ owner: s.owner, kind: entering ? "انكسار (دخول الزجاج)" : "انكسار (خروج من الزجاج)", inc: thI, out: thT, n1, n2 })
        push(tdir, r.I * (1 - R), entering ? s.owner : null, r.main)
        push(reflect(nn), r.I * R, r.inside, false)
    }
    return res
}

export function criticalAngle(um = 0.65) {
    return deg(Math.asin(1 / nGlass(um)))
}
