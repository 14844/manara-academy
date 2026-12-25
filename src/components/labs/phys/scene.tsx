"use client"

import { useEffect, useMemo, useRef } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import { EffectComposer, Bloom, ToneMapping } from "@react-three/postprocessing"
import { ToneMappingMode } from "postprocessing"
import * as THREE from "three"
import { FxProvider, setFxLayer, useFx } from "../chem/effects"
import { Player, type InputState } from "../chem/scene"
import { canvasTex, fitText, FONT, Sign } from "../chem/room"
import { COLS, ROWS, PART, PARTS, bands, type El, type ElState } from "./circuit"
import { OPT_PARTS, TABLE, F, trace, type OptEl, type OptKind } from "./optics"

export type PHeld = null | { kind: "part"; id: string; len?: number } | { kind: "opt"; id: OptKind } | { kind: "cutter" }

export type Pendulum = { L: number; theta: number; omega: number; running: boolean; t: number; count: number; lastSign: number; amp: number }
export type Spring = { m: number; x: number; v: number }

export type PSceneProps = {
    els: El[]
    states: Record<string, ElState>
    version: number
    opt: OptEl[]
    showNormals: boolean
    held: PHeld
    pending: number | null
    lightsOn: boolean
    paused: boolean
    input: React.MutableRefObject<InputState>
    pend: React.MutableRefObject<Pendulum>
    spring: React.MutableRefObject<Spring>
    hover: string | null
    onHover: (id: string | null) => void
    onInteract: (id: string) => void
    onPutBack: () => void
    onTick: (dt: number) => void
    quality: "high" | "low"
}

export const ROOM = { x: 7, z: 5, h: 3.2 }
const TOP = 0.92
const S = 0.14
const BOARD_Z = 0.3
export const OPT_C = new THREE.Vector3(4.4, 0.88, -1.3)
export const OBSTACLES: [number, number, number, number][] = [
    [-1.9, 1.9, -0.8, 0.8],
    [OPT_C.x - TABLE.w / 2 - 0.05, OPT_C.x + TABLE.w / 2 + 0.05, OPT_C.z - TABLE.h / 2 - 0.05, OPT_C.z + TABLE.h / 2 + 0.05],
    [-3.3, -0.7, -5, -4.4],
    [0.7, 3.3, -5, -4.4],
    [6.4, 7, 0.4, 3.2],
    [-7, -5.7, -3.0, -2.2],
    [-7, -5.7, 2.0, 2.8],
]

export function nodePos(i: number) {
    const c = i % COLS
    const r = Math.floor(i / COLS)
    return new THREE.Vector3((c - (COLS - 1) / 2) * S, TOP + 0.03, BOARD_Z + (r - (ROWS - 1) / 2) * S)
}
const tableToWorld = (x: number, y: number, h = 0.06) => new THREE.Vector3(OPT_C.x + x, OPT_C.y + h, OPT_C.z + y)
export const SPOTS: [number, number][] = (() => {
    const s: [number, number][] = []
    for (let r = 0; r < 4; r++) for (let c = 0; c < 8; c++) s.push([-0.7 + c * 0.2, -0.36 + r * 0.24])
    return s
})()

// ---------------- room shell ----------------
function Shell({ lightsOn }: { lightsOn: boolean }) {
    const floor = useMemo(() => {
        const t = canvasTex(512, 512, (ctx) => {
            for (let y = 0; y < 4; y++)
                for (let x = 0; x < 4; x++) {
                    const v = 205 + ((x + y) % 2) * 18
                    ctx.fillStyle = `rgb(${v - 6},${v},${v + 8})`
                    ctx.fillRect(x * 128, y * 128, 128, 128)
                    ctx.strokeStyle = "rgba(90,100,120,0.35)"
                    ctx.lineWidth = 3
                    ctx.strokeRect(x * 128, y * 128, 128, 128)
                }
        })
        t.wrapS = t.wrapT = THREE.RepeatWrapping
        t.repeat.set(7, 5)
        return t
    }, [])
    useEffect(() => () => floor.dispose(), [floor])
    const { x: X, z: Z, h: H } = ROOM
    const wall = useMemo(() => new THREE.MeshStandardMaterial({ color: "#e3e8ef", roughness: 0.9 }), [])
    return (
        <group>
            <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
                <planeGeometry args={[X * 2, Z * 2]} />
                <meshStandardMaterial map={floor} roughness={0.6} />
            </mesh>
            <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, H, 0]}>
                <planeGeometry args={[X * 2, Z * 2]} />
                <meshStandardMaterial color="#f5f6f8" roughness={1} />
            </mesh>
            {[
                { p: [0, H / 2, -Z], r: 0, w: X * 2 },
                { p: [0, H / 2, Z], r: Math.PI, w: X * 2 },
                { p: [-X, H / 2, 0], r: Math.PI / 2, w: Z * 2 },
                { p: [X, H / 2, 0], r: -Math.PI / 2, w: Z * 2 },
            ].map((w, i) => (
                <group key={i}>
                    <mesh position={w.p as [number, number, number]} rotation={[0, w.r, 0]} material={wall} receiveShadow>
                        <planeGeometry args={[w.w, H]} />
                    </mesh>
                    <mesh position={[(w.p[0] as number) * 0.999, 0.06, (w.p[2] as number) * 0.999]} rotation={[0, w.r, 0]}>
                        <planeGeometry args={[w.w, 0.12]} />
                        <meshStandardMaterial color="#1e3a8a" />
                    </mesh>
                </group>
            ))}
            {[[-3, -2], [3, -2], [-3, 2], [3, 2], [0, 0]].map(([x, z], i) => (
                <mesh key={i} position={[x, H - 0.02, z]} rotation={[Math.PI / 2, 0, 0]}>
                    <planeGeometry args={[1.2, 0.6]} />
                    <meshBasicMaterial color={lightsOn ? [1.6, 1.6, 1.55] : [0.15, 0.15, 0.17]} toneMapped={false} />
                </mesh>
            ))}
            <group position={[-4.2, 0, Z - 0.02]} rotation={[0, Math.PI, 0]}>
                <mesh position={[0, 1.05, 0]}>
                    <boxGeometry args={[1.0, 2.1, 0.05]} />
                    <meshStandardMaterial color="#6b4423" roughness={0.6} />
                </mesh>
                <Sign text="مخرج" bg="#15803d" position={[0, 2.3, 0.03]} width={0.7} />
            </group>
        </group>
    )
}

function Poster({ title, lines, position, rotation, w = 1.7, h = 1.2, bg = "#0f172a" }: { title: string; lines: [string, string][]; position: [number, number, number]; rotation?: [number, number, number]; w?: number; h?: number; bg?: string }) {
    const tex = useMemo(
        () =>
            canvasTex(1024, Math.round((1024 * h) / w), (ctx) => {
                const H = Math.round((1024 * h) / w)
                ctx.fillStyle = bg
                ctx.fillRect(0, 0, 1024, H)
                ctx.fillStyle = "#facc15"
                ctx.textAlign = "center"
                ctx.direction = "rtl"
                ctx.font = `bold 60px ${FONT}`
                ctx.fillText(title, 512, 80)
                const rowH = (H - 120) / lines.length
                lines.forEach(([ar, eq], i) => {
                    const y = 130 + i * rowH + rowH / 2
                    ctx.direction = "rtl"
                    ctx.textAlign = "right"
                    ctx.fillStyle = "#e2e8f0"
                    fitText(ctx, ar, 34, 470, "bold")
                    ctx.fillText(ar, 990, y)
                    ctx.direction = "ltr"
                    ctx.textAlign = "left"
                    ctx.fillStyle = "#7dd3fc"
                    fitText(ctx, eq, 40, 480, "bold")
                    ctx.fillText(eq, 30, y)
                })
            }),
        [title, lines, w, h, bg],
    )
    useEffect(() => () => tex.dispose(), [tex])
    return (
        <mesh position={position} rotation={rotation}>
            <planeGeometry args={[w, h]} />
            <meshStandardMaterial map={tex} roughness={0.7} />
        </mesh>
    )
}

const ELEC_LINES: [string, string][] = [
    ["قانون أوم", "V = I × R"],
    ["القدرة", "P = V I = I² R"],
    ["توالي", "R = R₁ + R₂ + …"],
    ["توازي", "1/R = 1/R₁ + 1/R₂"],
    ["مقاومة سلك", "R = ρ L / A"],
    ["الأميتر (توالي): مجزئ التيار", "Rs = Ig·Rg / (I − Ig)"],
    ["الفولتميتر (توازي): مضاعف الجهد", "Rm = V/Ig − Rg"],
    ["الأوميتر (الدائرة مفصولة)", "Rx = Vb / I − Rin"],
    ["الجلفانومتر الحساس", "Ig = 1 mA , Rg = 100 Ω"],
]
const OPT_LINES: [string, string][] = [
    ["قانون الانعكاس", "θi = θr"],
    ["قانون سنل", "n₁ sinθ₁ = n₂ sinθ₂"],
    ["الزاوية الحرجة", "sin θc = 1 / n"],
    ["المرايا الكروية", "f = R / 2"],
    ["قانون العدسات والمرايا", "1/f = 1/u + 1/v"],
    ["التكبير", "m = v / u"],
]
const MECH_LINES: [string, string][] = [
    ["البندول البسيط", "T = 2π √(L / g)"],
    ["عجلة الجاذبية", "g = 4π² L / T²"],
    ["قانون هوك", "F = k x"],
    ["الوزن", "W = m g"],
]

// ---------------- shelves with parts ----------------
type ShelfItem = { id: string; label: string; inter: string; render: () => React.ReactNode }
function Label({ text, position }: { text: string; position: [number, number, number] }) {
    const tex = useMemo(
        () =>
            canvasTex(512, 140, (ctx) => {
                ctx.fillStyle = "#fffdf5"
                ctx.fillRect(0, 0, 512, 140)
                ctx.strokeStyle = "#1e3a8a"
                ctx.lineWidth = 8
                ctx.strokeRect(4, 4, 504, 132)
                ctx.fillStyle = "#0f172a"
                ctx.textAlign = "center"
                ctx.direction = "rtl"
                fitText(ctx, text, 52, 480)
                ctx.fillText(text, 256, 90)
            }),
        [text],
    )
    useEffect(() => () => tex.dispose(), [tex])
    return (
        <mesh position={position}>
            <planeGeometry args={[0.36, 0.1]} />
            <meshStandardMaterial map={tex} roughness={0.7} />
        </mesh>
    )
}

function ShelfUnit({ title, color, pos, rotY, items, width = 2.4, perRow = 3 }: { title: string; color: string; pos: [number, number, number]; rotY: number; items: ShelfItem[]; width?: number; perRow?: number }) {
    const ys = [1.05, 1.5, 1.95]
    return (
        <group position={pos} rotation={[0, rotY, 0]}>
            <mesh position={[0, 0.42, 0]} castShadow receiveShadow>
                <boxGeometry args={[width, 0.84, 0.5]} />
                <meshStandardMaterial color="#e8edf3" roughness={0.6} />
            </mesh>
            <mesh position={[0, 0.86, 0]}>
                <boxGeometry args={[width + 0.04, 0.04, 0.54]} />
                <meshStandardMaterial color="#1f2937" />
            </mesh>
            {[-width / 2, width / 2].map((x) => (
                <mesh key={x} position={[x, 1.55, -0.05]}>
                    <boxGeometry args={[0.04, 1.4, 0.36]} />
                    <meshStandardMaterial color="#64748b" metalness={0.4} roughness={0.5} />
                </mesh>
            ))}
            <mesh position={[0, 1.55, -0.22]}>
                <boxGeometry args={[width, 1.4, 0.02]} />
                <meshStandardMaterial color="#cbd5e1" />
            </mesh>
            {ys.map((y) => (
                <mesh key={y} position={[0, y - 0.012, -0.05]} castShadow receiveShadow>
                    <boxGeometry args={[width, 0.025, 0.36]} />
                    <meshStandardMaterial color="#94a3b8" metalness={0.3} roughness={0.5} />
                </mesh>
            ))}
            <Sign text={title} bg={color} position={[0, 2.38, -0.1]} width={Math.min(2.2, width)} />
            {items.map((it, i) => {
                const row = Math.floor(i / perRow)
                const col = i % perRow
                const n = Math.min(perRow, items.length - row * perRow)
                const x = (col - (n - 1) / 2) * (width / (perRow + 0.2))
                return (
                    <group key={it.id} position={[x, ys[row], 0.02]} userData={{ inter: it.inter }}>
                        <mesh position={[0, 0.01, 0]} receiveShadow>
                            <boxGeometry args={[0.42, 0.02, 0.26]} />
                            <meshStandardMaterial color="#334155" roughness={0.6} />
                        </mesh>
                        <group position={[0, 0.02, 0]}>{it.render()}</group>
                        <Label text={it.label} position={[0, -0.06, 0.135]} />
                        <mesh position={[0, 0.1, 0]} visible={false}>
                            <boxGeometry args={[0.42, 0.22, 0.26]} />
                        </mesh>
                    </group>
                )
            })}
        </group>
    )
}

// ---------------- small component models ----------------
function ResistorModel({ ohm, broken, heat = 0 }: { ohm: number; broken?: boolean; heat?: number }) {
    const b = bands(ohm)
    return (
        <group rotation={[0, 0, Math.PI / 2]}>
            <mesh>
                <cylinderGeometry args={[0.009, 0.009, 0.05, 14]} />
                <meshStandardMaterial color={broken ? "#1a1a1a" : "#d9c39a"} emissive={heat > 0.4 ? "#ff3300" : "#000"} emissiveIntensity={Math.min(2, heat)} roughness={0.6} />
            </mesh>
            {!broken &&
                b.map((c, i) => (
                    <mesh key={i} position={[0, -0.016 + i * 0.009 + (i === 3 ? 0.006 : 0), 0]}>
                        <cylinderGeometry args={[0.0095, 0.0095, 0.004, 14]} />
                        <meshStandardMaterial color={c} />
                    </mesh>
                ))}
        </group>
    )
}

function BulbModel({ bright = 0, broken, withLight = true }: { bright?: number; broken?: boolean; withLight?: boolean }) {
    const glow = broken ? 0 : bright
    return (
        <group>
            <mesh position={[0, 0.012, 0]}>
                <boxGeometry args={[0.04, 0.024, 0.04]} />
                <meshStandardMaterial color="#1f2937" />
            </mesh>
            <mesh position={[0, 0.03, 0]}>
                <cylinderGeometry args={[0.009, 0.009, 0.014, 12]} />
                <meshStandardMaterial color="#b0b7bf" metalness={0.8} roughness={0.3} />
            </mesh>
            <mesh position={[0, 0.052, 0]}>
                <sphereGeometry args={[0.02, 20, 16]} />
                <meshStandardMaterial color={broken ? "#5b5b5b" : "#fff8dc"} emissive="#ffcc55" emissiveIntensity={glow * 6} transparent opacity={0.75} toneMapped={glow < 0.05} />
            </mesh>
            {withLight && glow > 0.03 && <pointLight position={[0, 0.06, 0]} intensity={glow * 0.8} distance={1.6} decay={2} color="#ffd27a" />}
        </group>
    )
}

function CellModel() {
    return (
        <group rotation={[0, 0, Math.PI / 2]}>
            <mesh>
                <cylinderGeometry args={[0.012, 0.012, 0.05, 16]} />
                <meshStandardMaterial color="#1d4ed8" roughness={0.4} />
            </mesh>
            <mesh position={[0, 0.0125, 0]}>
                <cylinderGeometry args={[0.0122, 0.0122, 0.025, 16]} />
                <meshStandardMaterial color="#111827" roughness={0.4} />
            </mesh>
            <mesh position={[0, -0.028, 0]}>
                <cylinderGeometry args={[0.004, 0.004, 0.006, 10]} />
                <meshStandardMaterial color="#d1d5db" metalness={0.9} />
            </mesh>
        </group>
    )
}

function SwitchModel({ closed }: { closed?: boolean }) {
    return (
        <group>
            <mesh position={[0, 0.006, 0]}>
                <boxGeometry args={[0.05, 0.012, 0.025]} />
                <meshStandardMaterial color="#7c2d12" roughness={0.6} />
            </mesh>
            <group position={[0.02, 0.016, 0]} rotation={[0, 0, closed ? 0 : 0.8]}>
                <mesh position={[-0.02, 0, 0]}>
                    <boxGeometry args={[0.045, 0.004, 0.008]} />
                    <meshStandardMaterial color="#d4d4d8" metalness={0.9} roughness={0.2} />
                </mesh>
                <mesh position={[-0.042, 0.004, 0]}>
                    <sphereGeometry args={[0.005, 10, 8]} />
                    <meshStandardMaterial color="#111" />
                </mesh>
            </group>
        </group>
    )
}

function RheostatModel({ frac = 0.5 }: { frac?: number }) {
    return (
        <group>
            <mesh position={[0, 0.02, 0]}>
                <cylinderGeometry args={[0.016, 0.016, 0.09, 16]} />
                <meshStandardMaterial color="#b45309" metalness={0.6} roughness={0.35} />
            </mesh>
            <mesh position={[0, 0.02, 0]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.0165, 0.0165, 0.09, 16, 1, true]} />
                <meshStandardMaterial color="#78350f" wireframe />
            </mesh>
            <mesh position={[-0.045 + frac * 0.09, 0.042, 0]}>
                <boxGeometry args={[0.01, 0.012, 0.03]} />
                <meshStandardMaterial color="#111" />
            </mesh>
        </group>
    )
}

// ---------------- devices (meters / supply) ----------------
const DEVICE_STYLE: Record<string, { color: string; sym: string; scale: string[]; center?: boolean }> = {
    ammeter: { color: "#b91c1c", sym: "A", scale: ["0", "1", "2", "3"] },
    voltmeter: { color: "#1d4ed8", sym: "V", scale: ["0", "5", "10", "15"] },
    galvanometer: { color: "#047857", sym: "G", scale: ["-1", "-0.5", "0", "0.5", "1"], center: true },
    ohmmeter: { color: "#7c3aed", sym: "Ω", scale: ["∞", "3k", "1.5k", "500", "0"] },
}

function dialTexture(kind: string) {
    const st = DEVICE_STYLE[kind]
    return canvasTex(512, 400, (ctx) => {
        ctx.fillStyle = "#fbfaf5"
        ctx.fillRect(0, 0, 512, 400)
        ctx.strokeStyle = "#111"
        ctx.lineWidth = 4
        const cx = 256
        const cy = 360
        const R = 280
        const a0 = -Math.PI / 2 - 0.8
        const a1 = -Math.PI / 2 + 0.8
        ctx.beginPath()
        ctx.arc(cx, cy, R, a0, a1)
        ctx.stroke()
        const n = (st.scale.length - 1) * 5
        for (let i = 0; i <= n; i++) {
            const a = a0 + ((a1 - a0) * i) / n
            const L = i % 5 === 0 ? 30 : 14
            ctx.beginPath()
            ctx.moveTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R)
            ctx.lineTo(cx + Math.cos(a) * (R - L), cy + Math.sin(a) * (R - L))
            ctx.stroke()
        }
        ctx.fillStyle = "#111"
        ctx.font = `bold 30px ${FONT}`
        ctx.textAlign = "center"
        st.scale.forEach((s, i) => {
            const a = a0 + ((a1 - a0) * i) / (st.scale.length - 1)
            ctx.fillText(s, cx + Math.cos(a) * (R - 58), cy + Math.sin(a) * (R - 58) + 10)
        })
        ctx.fillStyle = st.color
        ctx.font = `bold 90px ${FONT}`
        ctx.fillText(st.sym, cx, 300)
        if (kind === "galvanometer") {
            ctx.font = `bold 26px ${FONT}`
            ctx.fillStyle = "#111"
            ctx.fillText("mA", cx, 340)
        }
    })
}

function supplyTexture(v: number, a: number, limited: boolean) {
    return canvasTex(512, 300, (ctx) => {
        ctx.fillStyle = "#111827"
        ctx.fillRect(0, 0, 512, 300)
        ctx.fillStyle = limited ? "#ef4444" : "#22c55e"
        ctx.font = `bold 110px monospace`
        ctx.textAlign = "center"
        ctx.fillText(v.toFixed(1).padStart(4, "0") + "V", 256, 140)
        ctx.fillStyle = "#fbbf24"
        ctx.font = `bold 70px monospace`
        ctx.fillText(Math.abs(a).toFixed(2) + "A", 256, 240)
        if (limited) {
            ctx.fillStyle = "#ef4444"
            ctx.font = `bold 40px ${FONT}`
            ctx.fillText("CC", 470, 50)
        }
    })
}

function Needle({ frac, kind }: { frac: number; kind: string }) {
    const ref = useRef<THREE.Group>(null)
    const ang = useRef(0)
    const vel = useRef(0)
    useFrame((_, dt) => {
        const center = DEVICE_STYLE[kind]?.center
        const f = THREE.MathUtils.clamp(frac, center ? -1.15 : -0.08, 1.12)
        // map: centre-zero → [-1,1]; others → [0,1]
        const target = center ? f * 0.8 : -0.8 + f * 1.6
        const d = Math.min(dt, 0.05)
        // damped needle (inertia + spring) like a real moving-coil meter
        vel.current += ((target - ang.current) * 90 - vel.current * 12) * d
        ang.current += vel.current * d
        if (ref.current) ref.current.rotation.z = -ang.current
    })
    return (
        <group ref={ref} position={[0, -0.04, 0.0015]}>
            <mesh position={[0, 0.032, 0]}>
                <boxGeometry args={[0.0018, 0.064, 0.001]} />
                <meshBasicMaterial color="#dc2626" />
            </mesh>
        </group>
    )
}

function Device({ el, st, at, node }: { el: El; st?: ElState; at: THREE.Vector3; node: (i: number) => THREE.Vector3 }) {
    const kind = PART[el.part].kind
    const dial = useMemo(() => (kind === "supply" ? null : dialTexture(kind)), [kind])
    const lim = !!st?.limited
    const amps = st?.reading ?? 0
    const sup = useMemo(() => (kind === "supply" ? supplyTexture(el.value, Math.round(amps * 100) / 100, lim) : null), [kind, el.value, amps, lim])
    useEffect(() => () => {
        dial?.dispose()
        sup?.dispose()
    }, [dial, sup])
    const color = kind === "supply" ? "#334155" : DEVICE_STYLE[kind].color
    const red = at.clone().add(new THREE.Vector3(0.035, -0.035, 0.05))
    const black = at.clone().add(new THREE.Vector3(-0.035, -0.035, 0.05))
    return (
        <group>
            <group position={at} userData={{ inter: `el:${el.id}` }}>
                <mesh castShadow>
                    <boxGeometry args={[0.15, 0.11, 0.09]} />
                    <meshStandardMaterial color={el.broken ? "#262626" : color} roughness={0.5} />
                </mesh>
                <mesh position={[0, 0.012, 0.0455]}>
                    <planeGeometry args={[0.12, 0.075]} />
                    <meshStandardMaterial map={(dial ?? sup)!} roughness={0.4} emissive={kind === "supply" ? "#ffffff" : "#000"} emissiveMap={sup ?? undefined} emissiveIntensity={kind === "supply" ? 0.6 : 0} />
                </mesh>
                {kind !== "supply" && (
                    <group position={[0, 0.012, 0.046]}>
                        <Needle frac={st?.frac ?? 0} kind={kind} />
                    </group>
                )}
                {[0.035, -0.035].map((x) => (
                    <mesh key={x} position={[x, -0.035, 0.05]}>
                        <cylinderGeometry args={[0.007, 0.007, 0.014, 12]} />
                        <meshStandardMaterial color={x > 0 ? "#dc2626" : "#111"} />
                    </mesh>
                ))}
            </group>
            <Lead from={red} to={node(el.p)} color="#dc2626" />
            <Lead from={black} to={node(el.n)} color="#111111" />
        </group>
    )
}

function Lead({ from, to, color, lift = 0.06, radius = 0.0028 }: { from: THREE.Vector3; to: THREE.Vector3; color: string; lift?: number; radius?: number }) {
    const key = [...from.toArray(), ...to.toArray()].map((v) => v.toFixed(4)).join(",")
    const geo = useMemo(() => {
        const [fx, fy, fz, tx, ty, tz] = key.split(",").map(Number)
        const from = new THREE.Vector3(fx, fy, fz)
        const to = new THREE.Vector3(tx, ty, tz)
        const mid = from.clone().add(to).multiplyScalar(0.5)
        mid.y = Math.max(from.y, to.y) + lift
        const curve = new THREE.CatmullRomCurve3([from, from.clone().lerp(mid, 0.6).setY(mid.y * 0.98 + from.y * 0.02), mid, to.clone().lerp(mid, 0.6).setY(mid.y * 0.98 + to.y * 0.02), to])
        return new THREE.TubeGeometry(curve, 30, radius, 6, false)
    }, [key, lift, radius])
    useEffect(() => () => geo.dispose(), [geo])
    return (
        <mesh geometry={geo} castShadow>
            <meshStandardMaterial color={color} roughness={0.5} />
        </mesh>
    )
}

const WIRE_COLORS = ["#dc2626", "#111111", "#2563eb", "#eab308", "#16a34a"]

function BoardElement({ el, st, index }: { el: El; st?: ElState; index: number }) {
    const a = nodePos(el.p)
    const b = nodePos(el.n)
    const kind = PART[el.part].kind
    const mid = a.clone().add(b).multiplyScalar(0.5)
    const dir = b.clone().sub(a)
    const len = dir.length()
    const yaw = Math.atan2(-dir.z, dir.x)
    if (kind === "wire") {
        return (
            <group userData={{ inter: `el:${el.id}` }}>
                <Lead from={a.clone().setY(a.y + 0.012)} to={b.clone().setY(b.y + 0.012)} color={WIRE_COLORS[index % WIRE_COLORS.length]} lift={0.02 + len * 0.15} radius={0.003} />
            </group>
        )
    }
    const bodyLen = 0.055
    const lead = Math.max(0, (len - bodyLen) / 2)
    return (
        <group userData={{ inter: `el:${el.id}` }}>
            {lead > 0.002 && (
                <>
                    <Lead from={a.clone().setY(a.y + 0.012)} to={a.clone().lerp(b, lead / len).setY(a.y + 0.02)} color="#a1a1aa" lift={0.002} radius={0.0012} />
                    <Lead from={b.clone().setY(b.y + 0.012)} to={b.clone().lerp(a, lead / len).setY(a.y + 0.02)} color="#a1a1aa" lift={0.002} radius={0.0012} />
                </>
            )}
            <group position={[mid.x, mid.y + 0.02, mid.z]} rotation={[0, yaw, 0]}>
                {kind === "resistor" && <ResistorModel ohm={el.value} broken={el.broken} heat={el.heat} />}
                {kind === "bulb" && (
                    <group position={[0, -0.02, 0]}>
                        <BulbModel bright={st?.bright ?? 0} broken={el.broken} />
                    </group>
                )}
                {kind === "cell" && (
                    <group rotation={[0, Math.PI, 0]}>
                        <CellModel />
                    </group>
                )}
                {kind === "switch" && (
                    <group position={[0, -0.015, 0]}>
                        <SwitchModel closed={el.closed} />
                    </group>
                )}
                {kind === "rheostat" && (
                    <group position={[0, -0.015, 0]}>
                        <RheostatModel frac={el.value / 100} />
                    </group>
                )}
                <mesh visible={false}>
                    <boxGeometry args={[Math.max(0.06, len), 0.05, 0.04]} />
                </mesh>
            </group>
        </group>
    )
}

// ---------------- electricity bench ----------------
function ElectricBench({ els, states, pending, hover, version }: { els: El[]; states: Record<string, ElState>; pending: number | null; hover: string | null; version: number }) {
    const fx = useFx()
    const brokenSeen = useRef(new Set<string>())
    const smoking = useRef(new Map<string, number>())
    const devices = els.filter((e) => PART[e.part].device)
    const devPos = (i: number) => new THREE.Vector3(-0.66 + i * 0.19, TOP + 0.055, BOARD_Z - 0.46)
    const tmp = useMemo(() => new THREE.Vector3(), [])

    useFrame(() => {
        const now = performance.now()
        for (const e of els) {
            const k = PART[e.part].kind
            const pos = PART[e.part].device ? devPos(devices.indexOf(e)) : nodePos(e.p).add(nodePos(e.n)).multiplyScalar(0.5)
            if (e.broken && !brokenSeen.current.has(e.id)) {
                brokenSeen.current.add(e.id)
                smoking.current.set(e.id, now + 6000)
                fx.glow.emit(pos.clone().setY(pos.y + 0.03), { count: 60, spread: 0.02, vel: [0, 0.4, 0], velJitter: 1.4, color: new THREE.Color(3, 2, 0.8), size: 0.01, life: 0.5, gravity: 2 })
                fx.glow.emit(pos.clone().setY(pos.y + 0.03), { count: 1, color: new THREE.Color(4, 3, 1.5), size: 0.15, life: 0.15 })
            }
            if (!e.broken) brokenSeen.current.delete(e.id)
            const until = smoking.current.get(e.id) ?? 0
            const hot = !e.broken && e.heat > 0.5 && k !== "cell"
            if ((until > now || hot) && Math.random() < 0.35) {
                tmp.copy(pos)
                tmp.y += 0.04
                fx.smoke.emit(tmp, { spread: 0.015, vel: [0, 0.12, 0], velJitter: 0.04, color: new THREE.Color(0.35, 0.35, 0.38), size: 0.025, life: 2.2, alpha: 0.5, grow: 3 })
            }
        }
    })
    void version
    return (
        <group>
            {/* island */}
            <mesh position={[0, 0.42, 0]} castShadow receiveShadow>
                <boxGeometry args={[3.6, 0.84, 1.4]} />
                <meshStandardMaterial color="#dde3ea" roughness={0.6} />
            </mesh>
            <mesh position={[0, TOP - 0.03, 0]} castShadow receiveShadow>
                <boxGeometry args={[3.7, 0.06, 1.5]} />
                <meshStandardMaterial color="#334155" roughness={0.5} />
            </mesh>
            {/* breadboard */}
            <mesh position={[0, TOP + 0.008, BOARD_Z]} receiveShadow>
                <boxGeometry args={[COLS * S + 0.06, 0.016, ROWS * S + 0.06]} />
                <meshStandardMaterial color="#cbd5e1" roughness={0.7} />
            </mesh>
            <Sign text="لوحة التوصيل: اختار طرفين للقطعة" bg="#1e3a8a" position={[0, TOP + 0.02, BOARD_Z + ROWS * S / 2 + 0.07]} rotation={[-Math.PI / 2, 0, 0]} width={0.62} />
            {Array.from({ length: COLS * ROWS }, (_, i) => {
                const p = nodePos(i)
                const active = pending === i
                const hov = hover === `node:${i}`
                return (
                    <group key={i} position={p} userData={{ inter: `node:${i}` }}>
                        <mesh position={[0, -0.008, 0]}>
                            <cylinderGeometry args={[0.012, 0.014, 0.022, 14]} />
                            <meshStandardMaterial color={active ? "#22c55e" : hov ? "#38bdf8" : "#a16207"} metalness={0.5} roughness={0.35} emissive={active ? "#16a34a" : hov ? "#0ea5e9" : "#000"} emissiveIntensity={active || hov ? 0.8 : 0} />
                        </mesh>
                        <mesh visible={false}>
                            <cylinderGeometry args={[0.03, 0.03, 0.05, 8]} />
                        </mesh>
                    </group>
                )
            })}
            {els
                .filter((e) => !PART[e.part].device)
                .map((e, i) => (
                    <BoardElement key={e.id} el={e} st={states[e.id]} index={i} />
                ))}
            {devices.map((e, i) => (
                <Device key={e.id} el={e} st={states[e.id]} at={devPos(i)} node={nodePos} />
            ))}
            {/* tools on the bench */}
            <group position={[1.35, TOP, 0.35]} userData={{ inter: "tool:cutter" }}>
                <mesh position={[0, 0.008, 0]} rotation={[0, 0.4, 0]}>
                    <boxGeometry args={[0.16, 0.012, 0.018]} />
                    <meshStandardMaterial color="#dc2626" roughness={0.5} />
                </mesh>
                <mesh position={[0.02, 0.008, -0.03]} rotation={[0, -0.3, 0]}>
                    <boxGeometry args={[0.16, 0.012, 0.018]} />
                    <meshStandardMaterial color="#dc2626" roughness={0.5} />
                </mesh>
                <mesh position={[0.09, 0.01, -0.02]}>
                    <boxGeometry args={[0.05, 0.014, 0.03]} />
                    <meshStandardMaterial color="#9ca3af" metalness={0.9} roughness={0.2} />
                </mesh>
                <Label text="قطّاعة (لشيل/قص القطع)" position={[0, 0.002, 0.08]} />
                <mesh position={[0, 0.03, 0]} visible={false}>
                    <boxGeometry args={[0.24, 0.08, 0.16]} />
                </mesh>
            </group>
            <group position={[-1.35, TOP, 0.35]} userData={{ inter: "part:wire" }}>
                <mesh position={[0, 0.04, 0]} rotation={[Math.PI / 2, 0, 0]}>
                    <torusGeometry args={[0.04, 0.02, 12, 30]} />
                    <meshStandardMaterial color="#b45309" metalness={0.7} roughness={0.3} />
                </mesh>
                <mesh position={[0, 0.04, 0]}>
                    <cylinderGeometry args={[0.022, 0.022, 0.07, 16]} />
                    <meshStandardMaterial color="#1f2937" />
                </mesh>
                <Label text="بكرة سلك نحاس" position={[0, 0.002, 0.1]} />
                <mesh position={[0, 0.04, 0]} visible={false}>
                    <boxGeometry args={[0.14, 0.1, 0.14]} />
                </mesh>
            </group>
        </group>
    )
}

// ---------------- optics table ----------------
const glass = new THREE.MeshPhysicalMaterial({ color: "#c7ecff", transparent: true, opacity: 0.32, roughness: 0.04, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false })
const chrome = new THREE.MeshStandardMaterial({ color: "#e5e7eb", metalness: 1, roughness: 0.06, side: THREE.DoubleSide })

function shapeGeometry(kind: OptKind, angle: number) {
    const f = new THREE.Vector2(Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180))
    const t = new THREE.Vector2(-f.y, f.x)
    let pts: THREE.Vector2[] = []
    const P = (a: number, b: number) => new THREE.Vector2(f.x * a + t.x * b, f.y * a + t.y * b)
    if (kind === "block") pts = [P(-0.08, -0.05), P(0.08, -0.05), P(0.08, 0.05), P(-0.08, 0.05)]
    else if (kind === "prism") {
        const r = 0.14 / Math.sqrt(3)
        pts = [90, 210, 330].map((d) => P(Math.cos((d * Math.PI) / 180) * r, Math.sin((d * Math.PI) / 180) * r))
    } else if (kind === "semi") {
        const R = 0.09
        for (let i = 0; i <= 24; i++) {
            const a = -Math.PI / 2 + (i / 24) * Math.PI
            pts.push(P(Math.cos(a) * R, Math.sin(a) * R))
        }
    }
    const shape = new THREE.Shape(pts.map((p) => new THREE.Vector2(p.x, -p.y)))
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.06, bevelEnabled: false })
    g.rotateX(-Math.PI / 2)
    return g
}

function OptModel({ e }: { e: OptEl }) {
    const a = (e.angle * Math.PI) / 180
    const yaw = a // local f (cos a, sin a) in table (x, z) → rotation about Y is -a... handled per model
    const geo = useMemo(() => (e.kind === "block" || e.kind === "prism" || e.kind === "semi" ? shapeGeometry(e.kind, e.angle) : null), [e.kind, e.angle])
    useEffect(() => () => geo?.dispose(), [geo])
    const fx = Math.cos(a)
    const fz = Math.sin(a)
    const rotY = Math.atan2(-fz, fx) // aligns local +x with f in world xz
    const arcFor = (cx: number, cz: number, dx: number, dz: number) => {
        const R = 2 * F
        const half = Math.asin(0.08 / R)
        const th = Math.atan2(dx, dz)
        return { pos: [cx, 0.06, cz] as [number, number, number], args: [R, R, 0.07, 32, 1, true, th - half, 2 * half] as [number, number, number, number, number, boolean, number, number] }
    }
    void yaw
    return (
        <group>
            <mesh position={[0, 0.012, 0]}>
                <cylinderGeometry args={[0.018, 0.022, 0.024, 14]} />
                <meshStandardMaterial color="#111827" metalness={0.5} roughness={0.4} />
            </mesh>
            {(e.kind === "laser" || e.kind === "white") && (
                <group rotation={[0, rotY, 0]}>
                    <mesh position={[0, 0.06, 0]} castShadow>
                        <boxGeometry args={[0.12, 0.04, 0.04]} />
                        <meshStandardMaterial color={e.kind === "laser" ? "#111827" : "#e5e7eb"} roughness={0.4} metalness={0.3} />
                    </mesh>
                    <mesh position={[0.062, 0.06, 0]} rotation={[0, 0, Math.PI / 2]}>
                        <cylinderGeometry args={[0.008, 0.008, 0.006, 12]} />
                        <meshBasicMaterial color={e.on === false ? "#333" : e.kind === "laser" ? (e.color === "green" ? "#4ade80" : e.color === "blue" ? "#60a5fa" : "#f87171") : "#ffffff"} toneMapped={false} />
                    </mesh>
                    <mesh position={[0, 0.03, 0]}>
                        <cylinderGeometry args={[0.006, 0.006, 0.04, 8]} />
                        <meshStandardMaterial color="#6b7280" />
                    </mesh>
                </group>
            )}
            {e.kind === "mirror" && (
                <group rotation={[0, rotY, 0]}>
                    <mesh position={[0, 0.06, 0]} material={chrome}>
                        <boxGeometry args={[0.003, 0.07, 0.16]} />
                    </mesh>
                    <mesh position={[-0.004, 0.06, 0]}>
                        <boxGeometry args={[0.004, 0.072, 0.162]} />
                        <meshStandardMaterial color="#374151" />
                    </mesh>
                </group>
            )}
            {(e.kind === "concave" || e.kind === "convex") &&
                (() => {
                    const s = e.kind === "concave" ? 1 : -1
                    const c = arcFor(fx * 2 * F * s, fz * 2 * F * s, -fx * s, -fz * s)
                    return (
                        <mesh position={c.pos} material={chrome}>
                            <cylinderGeometry args={c.args} />
                        </mesh>
                    )
                })()}
            {(e.kind === "lensConv" || e.kind === "lensDiv") && (
                <group rotation={[0, rotY, 0]}>
                    {e.kind === "lensConv" ? (
                        <mesh position={[0, 0.06, 0]} scale={[0.014, 0.05, 0.08]} material={glass}>
                            <sphereGeometry args={[1, 24, 16]} />
                        </mesh>
                    ) : (
                        <group position={[0, 0.06, 0]}>
                            {[-1, 1].map((s) => (
                                <mesh key={s} position={[0, 0, s * 0.06]} material={glass}>
                                    <boxGeometry args={[0.02, 0.1, 0.04]} />
                                </mesh>
                            ))}
                            <mesh material={glass}>
                                <boxGeometry args={[0.006, 0.1, 0.08]} />
                            </mesh>
                        </group>
                    )}
                </group>
            )}
            {geo && (
                <mesh geometry={geo} position={[0, 0.03, 0]} material={glass} />
            )}
            {e.kind === "screen" && (
                <group rotation={[0, rotY, 0]}>
                    <mesh position={[0, 0.07, 0]}>
                        <boxGeometry args={[0.006, 0.1, 0.2]} />
                        <meshStandardMaterial color="#f8fafc" roughness={0.9} />
                    </mesh>
                </group>
            )}
            <mesh position={[0, 0.06, 0]} visible={false}>
                <boxGeometry args={[0.18, 0.12, 0.18]} />
            </mesh>
        </group>
    )
}

function OpticsTable({ opt, showNormals, hover, held }: { opt: OptEl[]; showNormals: boolean; hover: string | null; held: PHeld }) {
    const res = useMemo(() => trace(opt), [opt])
    const occupied = new Set(opt.map((o) => `${o.x.toFixed(2)},${o.y.toFixed(2)}`))
    const top = useMemo(
        () =>
            canvasTex(1024, 600, (ctx) => {
                ctx.fillStyle = "#111827"
                ctx.fillRect(0, 0, 1024, 600)
                ctx.fillStyle = "#374151"
                for (let x = 0; x < 1024; x += 30) for (let y = 0; y < 600; y += 30) ctx.fillRect(x + 13, y + 13, 4, 4)
                ctx.strokeStyle = "rgba(148,163,184,0.25)"
                ctx.lineWidth = 2
                for (let x = 0; x <= 1024; x += 60) {
                    ctx.beginPath()
                    ctx.moveTo(x, 0)
                    ctx.lineTo(x, 600)
                    ctx.stroke()
                }
                for (let y = 0; y <= 600; y += 60) {
                    ctx.beginPath()
                    ctx.moveTo(0, y)
                    ctx.lineTo(1024, y)
                    ctx.stroke()
                }
            }),
        [],
    )
    useEffect(() => () => top.dispose(), [top])
    return (
        <group>
            <group position={[OPT_C.x, 0, OPT_C.z]}>
                <mesh position={[0, OPT_C.y / 2, 0]} castShadow receiveShadow>
                    <boxGeometry args={[TABLE.w, OPT_C.y, TABLE.h]} />
                    <meshStandardMaterial color="#475569" roughness={0.6} />
                </mesh>
                <mesh position={[0, OPT_C.y + 0.001, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
                    <planeGeometry args={[TABLE.w, TABLE.h]} />
                    <meshStandardMaterial map={top} roughness={0.7} />
                </mesh>
                <Sign text="طاولة البصريات (الليزر والمرايا والعدسات)" bg="#7c2d12" position={[0, OPT_C.y + 0.003, TABLE.h / 2 - 0.04]} rotation={[-Math.PI / 2, 0, 0]} width={0.9} />
            </group>
            {held?.kind === "opt" &&
                SPOTS.map(([x, y], i) => {
                    if (occupied.has(`${x.toFixed(2)},${y.toFixed(2)}`)) return null
                    const p = tableToWorld(x, y, 0.004)
                    return (
                        <mesh key={i} position={p} rotation={[-Math.PI / 2, 0, 0]} userData={{ inter: `spot:${i}` }}>
                            <circleGeometry args={[0.04, 20]} />
                            <meshBasicMaterial color={hover === `spot:${i}` ? "#22c55e" : "#38bdf8"} transparent opacity={hover === `spot:${i}` ? 0.9 : 0.35} />
                        </mesh>
                    )
                })}
            {opt.map((o) => (
                <group key={o.id} position={tableToWorld(o.x, o.y, 0)} userData={{ inter: `optel:${o.id}` }}>
                    <OptModel e={o} />
                </group>
            ))}
            <Beams segs={res.segs} />
            {showNormals &&
                res.normals.map((nm, i) => {
                    const a = tableToWorld(nm.p[0] - nm.n[0] * 0.07, nm.p[1] - nm.n[1] * 0.07)
                    const b = tableToWorld(nm.p[0] + nm.n[0] * 0.07, nm.p[1] + nm.n[1] * 0.07)
                    return <BeamSeg key={"n" + i} a={a} b={b} color="#ffffff" alpha={0.5} width={0.0012} />
                })}
            {res.spots.map((s, i) => (
                <mesh key={"s" + i} position={tableToWorld(s.p[0], s.p[1])}>
                    <sphereGeometry args={[0.006, 10, 8]} />
                    <meshBasicMaterial color={new THREE.Color(s.color).multiplyScalar(3)} toneMapped={false} />
                </mesh>
            ))}
        </group>
    )
}

function Beams({ segs }: { segs: { a: [number, number]; b: [number, number]; color: string; alpha: number }[] }) {
    return (
        <group>
            {segs.map((s, i) => (
                <BeamSeg key={i} a={tableToWorld(s.a[0], s.a[1])} b={tableToWorld(s.b[0], s.b[1])} color={s.color} alpha={Math.min(1, s.alpha)} />
            ))}
        </group>
    )
}

function BeamSeg({ a, b, color, alpha, width = 0.0022 }: { a: THREE.Vector3; b: THREE.Vector3; color: string; alpha: number; width?: number }) {
    const ref = useRef<THREE.Mesh>(null)
    const len = a.distanceTo(b)
    const mid = a.clone().add(b).multiplyScalar(0.5)
    const quat = useMemo(() => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()), [a, b])
    useEffect(() => {
        if (ref.current) setFxLayer(ref.current)
    }, [])
    return (
        <mesh ref={ref} position={mid} quaternion={quat}>
            <cylinderGeometry args={[width, width, len, 6, 1, true]} />
            <meshBasicMaterial color={new THREE.Color(color).multiplyScalar(2.2)} transparent opacity={0.35 + alpha * 0.65} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
        </mesh>
    )
}

// ---------------- mechanics corner ----------------
const PIVOT = new THREE.Vector3(-5.95, 2.05, -2.6)
const HOOK = new THREE.Vector3(-5.95, 1.95, 2.4)
const SPRING_L0 = 0.15
export const SPRING_K = 10

function PendulumRig({ pend }: { pend: React.MutableRefObject<Pendulum> }) {
    const bob = useRef<THREE.Mesh>(null)
    const str = useRef<THREE.Mesh>(null)
    useFrame((_, raw) => {
        const s = pend.current
        const dt = Math.min(raw, 0.05)
        if (s.running) {
            // RK-style sub-steps: θ'' = −(g/L) sinθ − c θ'
            const n = 8
            const h = dt / n
            for (let k = 0; k < n; k++) {
                const acc = -(9.81 / s.L) * Math.sin(s.theta) - 0.02 * s.omega
                s.omega += acc * h
                s.theta += s.omega * h
            }
            s.t += dt
            const sign = Math.sign(s.omega)
            if (sign > 0 && s.lastSign < 0) s.count += 1
            if (sign !== 0) s.lastSign = sign
        }
        const x = Math.sin(s.theta) * s.L
        const y = -Math.cos(s.theta) * s.L
        if (bob.current) bob.current.position.set(PIVOT.x, PIVOT.y + y, PIVOT.z + x)
        if (str.current) {
            str.current.position.set(PIVOT.x, PIVOT.y + y / 2, PIVOT.z + x / 2)
            str.current.scale.set(1, s.L, 1)
            str.current.rotation.set(-s.theta, 0, 0)
        }
    })
    return (
        <group>
            <mesh position={[-6.35, 0.03, -2.6]} castShadow>
                <boxGeometry args={[0.5, 0.06, 0.6]} />
                <meshStandardMaterial color="#1f2937" />
            </mesh>
            <mesh position={[-6.35, 1.07, -2.6]} castShadow>
                <cylinderGeometry args={[0.02, 0.02, 2.1, 12]} />
                <meshStandardMaterial color="#9ca3af" metalness={0.8} roughness={0.3} />
            </mesh>
            <mesh position={[-6.15, 2.08, -2.6]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.015, 0.015, 0.42, 10]} />
                <meshStandardMaterial color="#9ca3af" metalness={0.8} roughness={0.3} />
            </mesh>
            <mesh ref={str}>
                <cylinderGeometry args={[0.0015, 0.0015, 1, 6]} />
                <meshStandardMaterial color="#e5e7eb" />
            </mesh>
            <mesh ref={bob} castShadow>
                <sphereGeometry args={[0.035, 20, 16]} />
                <meshStandardMaterial color="#b45309" metalness={0.8} roughness={0.25} />
            </mesh>
            <group position={[-5.95, 1.2, -2.6]} userData={{ inter: "pendulum" }}>
                <mesh visible={false}>
                    <boxGeometry args={[0.3, 2, 1.2]} />
                </mesh>
            </group>
            <Sign text="البندول البسيط" bg="#0f766e" position={[-6.98, 2.35, -2.6]} rotation={[0, Math.PI / 2, 0]} width={1} />
        </group>
    )
}

function SpringRig({ spring }: { spring: React.MutableRefObject<Spring> }) {
    const coil = useRef<THREE.Group>(null)
    const mass = useRef<THREE.Group>(null)
    const ruler = useMemo(
        () =>
            canvasTex(128, 1024, (ctx) => {
                ctx.fillStyle = "#fde68a"
                ctx.fillRect(0, 0, 128, 1024)
                ctx.fillStyle = "#111"
                ctx.font = "bold 26px Arial"
                for (let cm = 0; cm <= 60; cm++) {
                    const y = (cm / 60) * 1024
                    const L = cm % 10 === 0 ? 60 : cm % 5 === 0 ? 40 : 22
                    ctx.fillRect(0, y, L, 3)
                    if (cm % 10 === 0) ctx.fillText(String(cm), 66, Math.min(1016, y + 24))
                }
            }),
        [],
    )
    useEffect(() => () => ruler.dispose(), [ruler])
    useFrame((_, raw) => {
        const s = spring.current
        const dt = Math.min(raw, 0.05)
        const m = 0.05 + s.m
        const n = 8
        for (let k = 0; k < n; k++) {
            const a = 9.81 - (SPRING_K / m) * s.x - 0.6 * s.v
            s.v += a * (dt / n)
            s.x += s.v * (dt / n)
        }
        const L = SPRING_L0 + s.x
        if (coil.current) {
            coil.current.position.set(HOOK.x, HOOK.y - L / 2, HOOK.z)
            coil.current.scale.set(1, Math.max(0.05, L / SPRING_L0), 1)
        }
        if (mass.current) mass.current.position.set(HOOK.x, HOOK.y - L, HOOK.z)
    })
    const slots = Math.round(spring.current.m / 0.05)
    return (
        <group>
            <mesh position={[-6.35, 0.03, 2.4]} castShadow>
                <boxGeometry args={[0.5, 0.06, 0.6]} />
                <meshStandardMaterial color="#1f2937" />
            </mesh>
            <mesh position={[-6.35, 1.0, 2.4]} castShadow>
                <cylinderGeometry args={[0.02, 0.02, 2.0, 12]} />
                <meshStandardMaterial color="#9ca3af" metalness={0.8} roughness={0.3} />
            </mesh>
            <mesh position={[-6.15, 1.98, 2.4]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.015, 0.015, 0.42, 10]} />
                <meshStandardMaterial color="#9ca3af" metalness={0.8} roughness={0.3} />
            </mesh>
            <group ref={coil}>
                {Array.from({ length: 12 }, (_, i) => (
                    <mesh key={i} position={[0, -SPRING_L0 / 2 + (i + 0.5) * (SPRING_L0 / 12), 0]} rotation={[Math.PI / 2 + 0.15, 0, 0]}>
                        <torusGeometry args={[0.018, 0.0022, 6, 20]} />
                        <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.25} />
                    </mesh>
                ))}
            </group>
            <group ref={mass}>
                <mesh position={[0, -0.01, 0]}>
                    <cylinderGeometry args={[0.003, 0.003, 0.02, 6]} />
                    <meshStandardMaterial color="#6b7280" />
                </mesh>
                {Array.from({ length: slots + 1 }, (_, i) => (
                    <mesh key={i} position={[0, -0.025 - i * 0.013, 0]}>
                        <cylinderGeometry args={[0.022, 0.022, 0.012, 20]} />
                        <meshStandardMaterial color={i === 0 ? "#374151" : "#a16207"} metalness={0.7} roughness={0.3} />
                    </mesh>
                ))}
            </group>
            <mesh position={[HOOK.x, HOOK.y - 0.3 - SPRING_L0 + 0.15, HOOK.z - 0.07]} rotation={[0, Math.PI / 2, 0]}>
                <planeGeometry args={[0.04, 0.6]} />
                <meshStandardMaterial map={ruler} side={THREE.DoubleSide} />
            </mesh>
            <group position={[-5.95, 1.4, 2.4]} userData={{ inter: "spring" }}>
                <mesh visible={false}>
                    <boxGeometry args={[0.3, 1.4, 0.6]} />
                </mesh>
            </group>
            <Sign text="قانون هوك (الزنبرك)" bg="#0f766e" position={[-6.98, 2.35, 2.4]} rotation={[0, Math.PI / 2, 0]} width={1.1} />
        </group>
    )
}

// ---------------- held item ----------------
function HeldItem({ held }: { held: PHeld }) {
    const g = useRef<THREE.Group>(null)
    const { camera } = useThree()
    useFrame(() => {
        if (!g.current) return
        g.current.position.copy(camera.position)
        g.current.quaternion.copy(camera.quaternion)
        setFxLayer(g.current)
    })
    if (!held) return null
    const part = held.kind === "part" ? PART[held.id] : null
    return (
        <group ref={g}>
            <group position={[0.2, -0.17, -0.38]} rotation={[0.3, -0.4, 0]} scale={1.6}>
                {held.kind === "cutter" && (
                    <group rotation={[0, 0.3, 0]}>
                        <mesh rotation={[0, 0.25, 0]}>
                            <boxGeometry args={[0.12, 0.01, 0.014]} />
                            <meshStandardMaterial color="#dc2626" />
                        </mesh>
                        <mesh rotation={[0, -0.25, 0]}>
                            <boxGeometry args={[0.12, 0.01, 0.014]} />
                            <meshStandardMaterial color="#dc2626" />
                        </mesh>
                        <mesh position={[0.07, 0, 0]}>
                            <boxGeometry args={[0.04, 0.012, 0.024]} />
                            <meshStandardMaterial color="#9ca3af" metalness={0.9} roughness={0.2} />
                        </mesh>
                    </group>
                )}
                {part?.kind === "wire" && (
                    <mesh rotation={[Math.PI / 2, 0, 0]}>
                        <torusGeometry args={[0.03, 0.012, 10, 24]} />
                        <meshStandardMaterial color="#b45309" metalness={0.7} roughness={0.3} />
                    </mesh>
                )}
                {part?.kind === "resistor" && <ResistorModel ohm={part.value} />}
                {part?.kind === "bulb" && <BulbModel withLight={false} />}
                {part?.kind === "cell" && <CellModel />}
                {part?.kind === "switch" && <SwitchModel />}
                {part?.kind === "rheostat" && <RheostatModel />}
                {part?.device && (
                    <mesh scale={0.45}>
                        <boxGeometry args={[0.07, 0.05, 0.04]} />
                        <meshStandardMaterial color={part.kind === "supply" ? "#334155" : DEVICE_STYLE[part.kind].color} />
                    </mesh>
                )}
                {held.kind === "opt" && (
                    <group scale={0.5} position={[0, -0.03, 0]}>
                        <OptModel e={{ id: "held", kind: held.id, x: 0, y: 0, angle: 180, on: false }} />
                    </group>
                )}
            </group>
        </group>
    )
}

// ---------------- composed scene ----------------
export function PhysScene(props: PSceneProps) {
    const { lightsOn } = props
    const k = lightsOn ? 1 : 0.07
    const elecItems: ShelfItem[] = useMemo(
        () =>
            PARTS.filter((p) => !p.device && p.kind !== "wire").map((p) => ({
                id: p.id,
                label: p.ar,
                inter: `part:${p.id}`,
                render: () => (
                    <group position={[0, 0.03, 0]} scale={1.8}>
                        {p.kind === "resistor" && <ResistorModel ohm={p.value} />}
                        {p.kind === "bulb" && <BulbModel withLight={false} />}
                        {p.kind === "cell" && <CellModel />}
                        {p.kind === "switch" && <SwitchModel />}
                        {p.kind === "rheostat" && <RheostatModel />}
                    </group>
                ),
            })),
        [],
    )
    const devItems: ShelfItem[] = useMemo(
        () =>
            PARTS.filter((p) => p.device).map((p) => ({
                id: p.id,
                label: p.ar,
                inter: `part:${p.id}`,
                render: () => (
                    <mesh position={[0, 0.06, 0]}>
                        <boxGeometry args={[0.15, 0.11, 0.09]} />
                        <meshStandardMaterial color={p.kind === "supply" ? "#334155" : DEVICE_STYLE[p.kind].color} roughness={0.5} />
                    </mesh>
                ),
            })),
        [],
    )
    const optItems: ShelfItem[] = useMemo(
        () =>
            OPT_PARTS.map((p) => ({
                id: p.id,
                label: p.ar,
                inter: `opt:${p.id}`,
                render: () => (
                    <group scale={0.8}>
                        <OptModel e={{ id: "shelf-" + p.id, kind: p.id, x: 0, y: 0, angle: 90, on: false }} />
                    </group>
                ),
            })),
        [],
    )
    return (
        <>
            <color attach="background" args={[lightsOn ? "#dfe6ee" : "#05070c"]} />
            <ambientLight intensity={0.45 * k} />
            <hemisphereLight args={["#ffffff", "#b9b2a3", 0.75 * k]} />
            <directionalLight position={[-4, 6, 3]} intensity={1.5 * k} castShadow={props.quality === "high" && lightsOn} shadow-mapSize={[2048, 2048]} shadow-camera-left={-8} shadow-camera-right={8} shadow-camera-top={6} shadow-camera-bottom={-6} shadow-bias={-0.0004} />
            <pointLight position={[0, 2.9, 0]} intensity={3 * k} distance={9} decay={1.6} color="#fffaf0" />
            <pointLight position={[-3.5, 2.9, -2.5]} intensity={4 * k} distance={8} decay={1.6} color="#fffaf0" />
            <pointLight position={[3.5, 2.9, -2.5]} intensity={4 * k} distance={8} decay={1.6} color="#fffaf0" />
            {!lightsOn && <pointLight position={[OPT_C.x, 2.2, OPT_C.z + 1]} intensity={0.6} distance={4} color="#93c5fd" />}
            <FxProvider>
                <Shell lightsOn={lightsOn} />
                <Poster title="قوانين الكهربية والأجهزة" lines={ELEC_LINES} position={[0, 1.75, -4.99]} w={1.25} h={1.5} />
                <Poster title="قوانين الضوء" lines={OPT_LINES} position={[6.99, 1.85, -1.3]} rotation={[0, -Math.PI / 2, 0]} w={1.6} h={1.1} bg="#3b0764" />
                <Poster title="الميكانيكا" lines={MECH_LINES} position={[-6.99, 1.85, 0]} rotation={[0, Math.PI / 2, 0]} w={1.4} h={0.9} bg="#064e3b" />
                <ShelfUnit title="قطع الدوائر" color="#b91c1c" pos={[-2, 0, -4.72]} rotY={0} items={elecItems} perRow={4} />
                <ShelfUnit title="الأجهزة والمصادر" color="#1d4ed8" pos={[2, 0, -4.72]} rotY={0} items={devItems} perRow={3} />
                <ShelfUnit title="أدوات البصريات" color="#7c2d12" pos={[6.72, 0, 1.8]} rotY={-Math.PI / 2} items={optItems} perRow={4} width={2.6} />
                <ElectricBench els={props.els} states={props.states} pending={props.pending} hover={props.hover} version={props.version} />
                <OpticsTable opt={props.opt} showNormals={props.showNormals} hover={props.hover} held={props.held} />
                <PendulumRig pend={props.pend} />
                <SpringRig spring={props.spring} />
                {/* light switch */}
                <group position={[6.98, 1.35, -3.3]} rotation={[0, -Math.PI / 2, 0]} userData={{ inter: "lights" }}>
                    <mesh>
                        <boxGeometry args={[0.12, 0.18, 0.03]} />
                        <meshStandardMaterial color="#f8fafc" />
                    </mesh>
                    <mesh position={[0, lightsOn ? 0.03 : -0.03, 0.02]}>
                        <boxGeometry args={[0.04, 0.06, 0.02]} />
                        <meshStandardMaterial color={lightsOn ? "#22c55e" : "#ef4444"} emissive={lightsOn ? "#16a34a" : "#b91c1c"} emissiveIntensity={0.8} />
                    </mesh>
                    <Sign text="النور" bg="#334155" position={[0, 0.17, 0]} width={0.3} />
                </group>
                <HeldItem held={props.held} />
                <Player
                    paused={props.paused}
                    input={props.input}
                    onHover={props.onHover}
                    onInteract={props.onInteract}
                    onPutBack={props.onPutBack}
                    room={ROOM}
                    obstacles={OBSTACLES}
                    start={[0, 1.15, 0, -0.7]}
                    reach={3}
                />
                <Ticker onTick={props.onTick} />
            </FxProvider>
            {props.quality === "high" && (
                <EffectComposer multisampling={0}>
                    <Bloom intensity={0.8} luminanceThreshold={1} luminanceSmoothing={0.2} mipmapBlur />
                    <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
                </EffectComposer>
            )}
        </>
    )
}

function Ticker({ onTick }: { onTick: (dt: number) => void }) {
    useFrame((_, dt) => onTick(Math.min(dt, 0.1)))
    return null
}
