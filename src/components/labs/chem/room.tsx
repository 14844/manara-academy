"use client"

import { useEffect, useMemo } from "react"
import * as THREE from "three"
import { HAZARD_AR, REAGENTS, type Reagent, type ShelfId } from "./chemistry"

export const FONT = "Tahoma, 'Segoe UI', Arial, sans-serif"

// ---------------- canvas textures ----------------
export function canvasTex(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
    const c = document.createElement("canvas")
    c.width = w
    c.height = h
    const ctx = c.getContext("2d")!
    draw(ctx)
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 8
    return t
}

export function fitText(ctx: CanvasRenderingContext2D, text: string, size: number, maxW: number, weight = "bold") {
    let s = size
    do {
        ctx.font = `${weight} ${s}px ${FONT}`
        s -= 2
    } while (ctx.measureText(text).width > maxW && s > 12)
}

export const HAZARD_COLOR: Record<string, string> = {
    water: "#e11d48",
    flammable: "#ea580c",
    corrosive: "#dc2626",
    toxic: "#7c3aed",
    oxidizer: "#ca8a04",
    irritant: "#f59e0b",
}

export function capColor(r: Reagent) {
    return r.hazards.length ? HAZARD_COLOR[r.hazards[0]] : "#1f6feb"
}

export function useLabelTexture(r: Reagent) {
    const tex = useMemo(
        () =>
            canvasTex(512, 300, (ctx) => {
                ctx.fillStyle = "#fffdf6"
                ctx.fillRect(0, 0, 512, 300)
                ctx.fillStyle = capColor(r)
                ctx.fillRect(0, 0, 512, 46)
                ctx.fillStyle = "#ffffff"
                ctx.textAlign = "center"
                ctx.direction = "rtl"
                ctx.font = `bold 28px ${FONT}`
                ctx.fillText(r.hazards.length ? "⚠ " + HAZARD_AR[r.hazards[0]] : "مادة معملية", 256, 34)
                ctx.fillStyle = "#111827"
                fitText(ctx, r.ar, 50, 480)
                ctx.fillText(r.ar, 256, 118)
                ctx.direction = "ltr"
                ctx.fillStyle = "#1e3a8a"
                fitText(ctx, r.formula, 64, 470)
                ctx.fillText(r.formula, 256, 196)
                ctx.fillStyle = "#6b7280"
                ctx.font = `bold 26px ${FONT}`
                ctx.fillText(r.en, 256, 248)
                ctx.strokeStyle = capColor(r)
                ctx.lineWidth = 8
                ctx.strokeRect(4, 4, 504, 292)
            }),
        [r],
    )
    useEffect(() => () => tex.dispose(), [tex])
    return tex
}

function signTexture(text: string, bg: string) {
    return canvasTex(1024, 160, (ctx) => {
        ctx.fillStyle = bg
        ctx.fillRect(0, 0, 1024, 160)
        ctx.fillStyle = "#ffffff"
        ctx.textAlign = "center"
        ctx.direction = "rtl"
        fitText(ctx, text, 84, 960)
        ctx.fillText(text, 512, 110)
    })
}

export function Sign({ text, bg, position, rotation, width = 1.6 }: { text: string; bg: string; position: [number, number, number]; rotation?: [number, number, number]; width?: number }) {
    const tex = useMemo(() => signTexture(text, bg), [text, bg])
    useEffect(() => () => tex.dispose(), [tex])
    return (
        <mesh position={position} rotation={rotation}>
            <planeGeometry args={[width, width * 0.156]} />
            <meshStandardMaterial map={tex} roughness={0.6} />
        </mesh>
    )
}

// ---------------- jars ----------------
const glassMat = new THREE.MeshPhysicalMaterial({ color: "#e8f4ff", transparent: true, opacity: 0.28, roughness: 0.05, metalness: 0, clearcoat: 1, depthWrite: false })
const brownGlass = new THREE.MeshPhysicalMaterial({ color: "#6b3a12", transparent: true, opacity: 0.85, roughness: 0.15, clearcoat: 1 })

export function JarModel({ r }: { r: Reagent }) {
    const label = useLabelTexture(r)
    const cap = capColor(r)
    const liquid = r.kind !== "solid"
    if (r.style === "washbottle") {
        return (
            <group>
                <mesh position={[0, 0.1, 0]} castShadow>
                    <cylinderGeometry args={[0.05, 0.055, 0.2, 24]} />
                    <meshStandardMaterial color="#f3f6fa" roughness={0.5} transparent opacity={0.92} />
                </mesh>
                <mesh position={[0, 0.09, 0]}>
                    <cylinderGeometry args={[0.0565, 0.0565, 0.08, 24, 1, true, -0.8, 1.6]} />
                    <meshStandardMaterial map={label} roughness={0.7} />
                </mesh>
                <mesh position={[0, 0.215, 0]}>
                    <cylinderGeometry args={[0.025, 0.03, 0.03, 16]} />
                    <meshStandardMaterial color="#1f6feb" />
                </mesh>
                <mesh position={[0.02, 0.26, 0]} rotation={[0, 0, -0.9]}>
                    <cylinderGeometry args={[0.004, 0.004, 0.09, 8]} />
                    <meshStandardMaterial color="#f3f6fa" />
                </mesh>
            </group>
        )
    }
    if (r.style === "dropper") {
        return (
            <group>
                <mesh position={[0, 0.06, 0]} material={brownGlass} castShadow>
                    <cylinderGeometry args={[0.035, 0.035, 0.12, 20]} />
                </mesh>
                <mesh position={[0, 0.055, 0]}>
                    <cylinderGeometry args={[0.0365, 0.0365, 0.07, 20, 1, true, -0.85, 1.7]} />
                    <meshStandardMaterial map={label} roughness={0.7} />
                </mesh>
                <mesh position={[0, 0.135, 0]}>
                    <cylinderGeometry args={[0.018, 0.022, 0.03, 16]} />
                    <meshStandardMaterial color="#111" />
                </mesh>
                <mesh position={[0, 0.165, 0]}>
                    <sphereGeometry args={[0.017, 16, 12]} />
                    <meshStandardMaterial color={cap} roughness={0.6} />
                </mesh>
            </group>
        )
    }
    if (r.style === "bottle") {
        return (
            <group>
                <mesh position={[0, 0.1, 0]} material={glassMat}>
                    <cylinderGeometry args={[0.055, 0.055, 0.2, 28]} />
                </mesh>
                <mesh position={[0, 0.215, 0]} material={glassMat}>
                    <cylinderGeometry args={[0.022, 0.055, 0.03, 28]} />
                </mesh>
                <mesh position={[0, 0.076, 0]}>
                    <cylinderGeometry args={[0.05, 0.05, 0.148, 24]} />
                    <meshStandardMaterial color={r.color} transparent opacity={liquid ? 0.55 : 0.9} roughness={0.2} />
                </mesh>
                <mesh position={[0, 0.1, 0]}>
                    <cylinderGeometry args={[0.0565, 0.0565, 0.1, 28, 1, true, -0.8, 1.6]} />
                    <meshStandardMaterial map={label} roughness={0.7} />
                </mesh>
                <mesh position={[0, 0.25, 0]} castShadow>
                    <cylinderGeometry args={[0.024, 0.024, 0.04, 20]} />
                    <meshStandardMaterial color={cap} roughness={0.5} />
                </mesh>
            </group>
        )
    }
    // jar / oiljar / ribbon
    const oil = r.style === "oiljar"
    return (
        <group>
            <mesh position={[0, 0.075, 0]} material={glassMat}>
                <cylinderGeometry args={[0.065, 0.065, 0.15, 28]} />
            </mesh>
            {oil ? (
                <>
                    <mesh position={[0, 0.055, 0]}>
                        <cylinderGeometry args={[0.06, 0.06, 0.1, 24]} />
                        <meshStandardMaterial color="#e7c65a" transparent opacity={0.55} roughness={0.1} />
                    </mesh>
                    {[[-0.02, 0.02], [0.022, -0.01], [0, 0.025], [0.01, 0.01]].map(([x, z], i) => (
                        <mesh key={i} position={[x, 0.018 + i * 0.006, z]} rotation={[i, i * 2, 0]}>
                            <boxGeometry args={[0.022, 0.016, 0.02]} />
                            <meshStandardMaterial color={r.color} metalness={0.6} roughness={0.35} />
                        </mesh>
                    ))}
                </>
            ) : r.style === "ribbon" ? (
                <mesh position={[0, 0.06, 0]} rotation={[Math.PI / 2, 0, 0]}>
                    <torusGeometry args={[0.035, 0.008, 8, 40]} />
                    <meshStandardMaterial color={r.color} metalness={0.8} roughness={0.25} />
                </mesh>
            ) : (
                <mesh position={[0, 0.04, 0]}>
                    <cylinderGeometry args={[0.06, 0.06, 0.075, 24]} />
                    <meshStandardMaterial color={r.color} roughness={0.9} metalness={r.id === "zn" || r.id === "fe" ? 0.5 : 0} />
                </mesh>
            )}
            <mesh position={[0, 0.085, 0]}>
                <cylinderGeometry args={[0.0665, 0.0665, 0.09, 28, 1, true, -0.85, 1.7]} />
                <meshStandardMaterial map={label} roughness={0.7} />
            </mesh>
            <mesh position={[0, 0.162, 0]} castShadow>
                <cylinderGeometry args={[0.068, 0.068, 0.025, 28]} />
                <meshStandardMaterial color={cap} roughness={0.5} />
            </mesh>
        </group>
    )
}

// ---------------- shelves layout ----------------
type Unit = { shelf: ShelfId; title: string; color: string; pos: [number, number, number]; rotY: number; width: number; perRow: number }
export const UNITS: Unit[] = [
    { shelf: "acids", title: "الأحماض والقواعد والأدلة", color: "#b91c1c", pos: [-2, 0, -4.72], rotY: 0, width: 2.4, perRow: 3 },
    { shelf: "salts", title: "المحاليل الملحية", color: "#1d4ed8", pos: [2, 0, -4.72], rotY: 0, width: 2.4, perRow: 2 },
    { shelf: "solids", title: "الفلزات والمواد الصلبة", color: "#047857", pos: [-6.72, 0, 0], rotY: Math.PI / 2, width: 3, perRow: 3 },
]
const BOARD_Y = [1.05, 1.5, 1.95]
const SCALE = 1.35

/** world transform for each shelf reagent */
export function shelfSlots() {
    const slots: { r: Reagent; pos: THREE.Vector3; rotY: number }[] = []
    for (const u of UNITS) {
        const items = REAGENTS.filter((r) => r.shelf === u.shelf)
        items.forEach((r, i) => {
            const row = Math.floor(i / u.perRow)
            const col = i % u.perRow
            const n = Math.min(u.perRow, items.length - row * u.perRow)
            const lx = (col - (n - 1) / 2) * (u.width / (u.perRow + 0.3))
            const local = new THREE.Vector3(lx, BOARD_Y[row] + 0.012, 0.05)
            local.applyAxisAngle(new THREE.Vector3(0, 1, 0), u.rotY)
            slots.push({ r, pos: local.add(new THREE.Vector3(...u.pos)), rotY: u.rotY })
        })
    }
    return slots
}

const wood = new THREE.MeshStandardMaterial({ color: "#a47148", roughness: 0.7 })
const cabinet = new THREE.MeshStandardMaterial({ color: "#f1f3f5", roughness: 0.6 })
const dark = new THREE.MeshStandardMaterial({ color: "#1f2937", roughness: 0.4 })

function ShelfUnit({ u }: { u: Unit }) {
    const w = u.width
    return (
        <group position={u.pos} rotation={[0, u.rotY, 0]}>
            {/* base cabinet */}
            <mesh position={[0, 0.42, 0]} material={cabinet} castShadow receiveShadow>
                <boxGeometry args={[w, 0.84, 0.5]} />
            </mesh>
            <mesh position={[0, 0.86, 0]} material={dark} receiveShadow>
                <boxGeometry args={[w + 0.04, 0.04, 0.54]} />
            </mesh>
            {[-w / 4, w / 4].map((x) => (
                <mesh key={x} position={[x, 0.45, 0.252]}>
                    <boxGeometry args={[w / 2 - 0.04, 0.76, 0.01]} />
                    <meshStandardMaterial color="#e5e7eb" roughness={0.5} />
                </mesh>
            ))}
            {/* uprights + boards */}
            {[-w / 2, w / 2].map((x) => (
                <mesh key={x} position={[x, 1.55, -0.05]} material={wood} castShadow>
                    <boxGeometry args={[0.04, 1.4, 0.36]} />
                </mesh>
            ))}
            <mesh position={[0, 1.55, -0.22]} material={wood}>
                <boxGeometry args={[w, 1.4, 0.02]} />
            </mesh>
            {BOARD_Y.map((y) => (
                <mesh key={y} position={[0, y - 0.012, -0.05]} material={wood} castShadow receiveShadow>
                    <boxGeometry args={[w, 0.025, 0.36]} />
                </mesh>
            ))}
            <Sign text={u.title} bg={u.color} position={[0, 2.38, -0.1]} width={Math.min(2.2, w)} />
        </group>
    )
}

export function Jar({ r, pos, rotY, hidden }: { r: Reagent; pos: THREE.Vector3; rotY: number; hidden: boolean }) {
    return (
        <group position={pos} rotation={[0, rotY, 0]} scale={SCALE} visible={!hidden} userData={{ inter: `jar:${r.id}` }}>
            <JarModel r={r} />
            {/* invisible pick volume */}
            <mesh position={[0, 0.12, 0]} visible={false}>
                <cylinderGeometry args={[0.075, 0.075, 0.26, 8]} />
            </mesh>
        </group>
    )
}

// ---------------- posters ----------------
const PT: [string, number, number][] = (() => {
    const s = "H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr".split(" ")
    const out: [string, number, number][] = []
    out.push([s[0], 0, 0], [s[1], 17, 0])
    for (let r = 0; r < 2; r++) {
        const base = 2 + r * 8
        out.push([s[base], 0, r + 1], [s[base + 1], 1, r + 1])
        for (let k = 0; k < 6; k++) out.push([s[base + 2 + k], 12 + k, r + 1])
    }
    for (let k = 0; k < 18; k++) out.push([s[18 + k], k, 3])
    return out
})()
const GROUP_COLOR = (col: number, row: number) =>
    col === 0 && row > 0 ? "#ff8a80" : col === 1 ? "#ffd180" : col >= 2 && col <= 11 ? "#90caf9" : col === 17 ? "#ce93d8" : col === 16 ? "#a5d6a7" : "#fff59d"

function PeriodicPoster(props: { position: [number, number, number]; rotation: [number, number, number] }) {
    const tex = useMemo(
        () =>
            canvasTex(1400, 800, (ctx) => {
                ctx.fillStyle = "#0f172a"
                ctx.fillRect(0, 0, 1400, 800)
                ctx.fillStyle = "#fff"
                ctx.textAlign = "center"
                ctx.direction = "rtl"
                ctx.font = `bold 64px ${FONT}`
                ctx.fillText("الجدول الدوري للعناصر", 700, 90)
                const cw = 72, ch = 110, ox = 52, oy = 150
                PT.forEach(([sym, col, row], i) => {
                    const x = ox + col * cw, y = oy + row * (ch + 14)
                    ctx.fillStyle = GROUP_COLOR(col, row)
                    ctx.fillRect(x, y, cw - 6, ch)
                    ctx.fillStyle = "#111"
                    ctx.direction = "ltr"
                    ctx.font = `bold 34px ${FONT}`
                    ctx.fillText(sym, x + (cw - 6) / 2, y + 66)
                    ctx.font = `20px ${FONT}`
                    ctx.fillText(String(i + 1), x + (cw - 6) / 2, y + 26)
                })
            }),
        [],
    )
    useEffect(() => () => tex.dispose(), [tex])
    return (
        <mesh {...props}>
            <planeGeometry args={[2.4, 1.37]} />
            <meshStandardMaterial map={tex} roughness={0.7} />
        </mesh>
    )
}

const RULES = ["البس نضارة الأمان دايماً", "متلمسش المواد بإيدك", "متدوقش ولا تشم مباشرة", "ابعد وشك عن البيكر وقت التفاعل", "متسيبش النار والعة من غير ما تاخد بالك", "اغسل إيدك بعد التجربة"]
function SafetyPoster(props: { position: [number, number, number]; rotation?: [number, number, number] }) {
    const tex = useMemo(
        () =>
            canvasTex(700, 900, (ctx) => {
                ctx.fillStyle = "#fefce8"
                ctx.fillRect(0, 0, 700, 900)
                ctx.fillStyle = "#facc15"
                ctx.fillRect(0, 0, 700, 150)
                ctx.fillStyle = "#111"
                ctx.textAlign = "center"
                ctx.direction = "rtl"
                ctx.font = `bold 58px ${FONT}`
                ctx.fillText("⚠ قواعد الأمان", 350, 98)
                ctx.textAlign = "right"
                ctx.font = `bold 34px ${FONT}`
                RULES.forEach((t, i) => {
                    ctx.fillStyle = "#b91c1c"
                    ctx.fillText(`${i + 1}.`, 650, 240 + i * 110)
                    ctx.fillStyle = "#111"
                    fitText(ctx, t, 36, 560)
                    ctx.fillText(t, 600, 240 + i * 110)
                })
            }),
        [],
    )
    useEffect(() => () => tex.dispose(), [tex])
    return (
        <mesh {...props}>
            <planeGeometry args={[1.05, 1.35]} />
            <meshStandardMaterial map={tex} roughness={0.7} />
        </mesh>
    )
}

// ---------------- room ----------------
export const ROOM = { x: 7, z: 5, h: 3.2 }

/** obstacles in XZ: [minX, maxX, minZ, maxZ] */
export const OBSTACLES: [number, number, number, number][] = [
    [-1.9, 1.9, -0.8, 0.8], // island
    [-3.3, -0.7, -5, -4.4], // acids
    [0.7, 3.3, -5, -4.4], // salts
    [-7, -6.4, -1.6, 1.6], // solids
    [5.95, 7, -1.6, 1.6], // sink counter
    [5.9, 7, -4.8, -2.7], // fume hood
]

export function Room() {
    const floorTex = useMemo(() => {
        const t = canvasTex(512, 512, (ctx) => {
            for (let y = 0; y < 4; y++)
                for (let x = 0; x < 4; x++) {
                    const v = 222 + ((x + y) % 2) * 14 + Math.random() * 6
                    ctx.fillStyle = `rgb(${v},${v},${v - 4})`
                    ctx.fillRect(x * 128, y * 128, 128, 128)
                    ctx.strokeStyle = "rgba(120,120,120,0.35)"
                    ctx.lineWidth = 3
                    ctx.strokeRect(x * 128, y * 128, 128, 128)
                }
        })
        t.wrapS = t.wrapT = THREE.RepeatWrapping
        t.repeat.set(7, 5)
        return t
    }, [])
    const windowTex = useMemo(
        () =>
            canvasTex(256, 256, (ctx) => {
                const g = ctx.createLinearGradient(0, 0, 0, 256)
                g.addColorStop(0, "#7cc4ff")
                g.addColorStop(0.75, "#d9f0ff")
                g.addColorStop(1, "#b8d8a8")
                ctx.fillStyle = g
                ctx.fillRect(0, 0, 256, 256)
            }),
        [],
    )
    useEffect(() => () => {
        floorTex.dispose()
        windowTex.dispose()
    }, [floorTex, windowTex])
    const { x: X, z: Z, h: H } = ROOM
    const wallMat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#ece7dc", roughness: 0.9 }), [])
    return (
        <group>
            {/* floor / ceiling */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
                <planeGeometry args={[X * 2, Z * 2]} />
                <meshStandardMaterial map={floorTex} roughness={0.55} />
            </mesh>
            <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, H, 0]}>
                <planeGeometry args={[X * 2, Z * 2]} />
                <meshStandardMaterial color="#f8f8f6" roughness={1} />
            </mesh>
            {/* walls */}
            <mesh position={[0, H / 2, -Z]} material={wallMat} receiveShadow>
                <planeGeometry args={[X * 2, H]} />
            </mesh>
            <mesh position={[0, H / 2, Z]} rotation={[0, Math.PI, 0]} material={wallMat}>
                <planeGeometry args={[X * 2, H]} />
            </mesh>
            <mesh position={[-X, H / 2, 0]} rotation={[0, Math.PI / 2, 0]} material={wallMat} receiveShadow>
                <planeGeometry args={[Z * 2, H]} />
            </mesh>
            <mesh position={[X, H / 2, 0]} rotation={[0, -Math.PI / 2, 0]} material={wallMat}>
                <planeGeometry args={[Z * 2, H]} />
            </mesh>
            {/* wainscot stripe */}
            {[
                { p: [0, 0.06, -Z + 0.005] as [number, number, number], r: 0, w: X * 2 },
                { p: [0, 0.06, Z - 0.005] as [number, number, number], r: Math.PI, w: X * 2 },
                { p: [-X + 0.005, 0.06, 0] as [number, number, number], r: Math.PI / 2, w: Z * 2 },
                { p: [X - 0.005, 0.06, 0] as [number, number, number], r: -Math.PI / 2, w: Z * 2 },
            ].map((s, i) => (
                <mesh key={i} position={s.p} rotation={[0, s.r, 0]}>
                    <planeGeometry args={[s.w, 0.12]} />
                    <meshStandardMaterial color="#0f766e" />
                </mesh>
            ))}
            {/* windows on the left wall */}
            {[-3.3, 3.3].map((z) => (
                <group key={z} position={[-X + 0.01, 1.75, z]} rotation={[0, Math.PI / 2, 0]}>
                    <mesh>
                        <planeGeometry args={[1.6, 1.3]} />
                        <meshBasicMaterial map={windowTex} toneMapped={false} />
                    </mesh>
                    {[[0, 0.68, 1.7, 0.06], [0, -0.68, 1.7, 0.06], [0.83, 0, 0.06, 1.4], [-0.83, 0, 0.06, 1.4], [0, 0, 0.04, 1.3], [0, 0, 1.6, 0.04]].map(([x, y, w, h], i) => (
                        <mesh key={i} position={[x, y, 0.02]}>
                            <boxGeometry args={[w, h, 0.05]} />
                            <meshStandardMaterial color="#f8fafc" />
                        </mesh>
                    ))}
                </group>
            ))}
            {/* ceiling light panels */}
            {[[-3, -2], [3, -2], [-3, 2], [3, 2], [0, 0]].map(([x, z], i) => (
                <mesh key={i} position={[x, H - 0.02, z]} rotation={[Math.PI / 2, 0, 0]}>
                    <planeGeometry args={[1.2, 0.6]} />
                    <meshBasicMaterial color={[1.6, 1.6, 1.55]} toneMapped={false} />
                </mesh>
            ))}
            {/* door on the front wall */}
            <group position={[4.2, 0, Z - 0.02]} rotation={[0, Math.PI, 0]}>
                <mesh position={[0, 1.05, 0]}>
                    <boxGeometry args={[1.0, 2.1, 0.05]} />
                    <meshStandardMaterial color="#8b5a2b" roughness={0.6} />
                </mesh>
                <mesh position={[0.38, 1.0, 0.04]}>
                    <sphereGeometry args={[0.035, 12, 8]} />
                    <meshStandardMaterial color="#d4af37" metalness={0.9} roughness={0.2} />
                </mesh>
                <Sign text="مخرج طوارئ" bg="#15803d" position={[0, 2.3, 0.03]} width={0.9} />
            </group>
            {/* fire extinguisher */}
            <group position={[2.9, 0, Z - 0.15]}>
                <mesh position={[0, 0.35, 0]} castShadow>
                    <cylinderGeometry args={[0.08, 0.08, 0.55, 20]} />
                    <meshStandardMaterial color="#dc2626" roughness={0.35} />
                </mesh>
                <mesh position={[0, 0.68, 0]}>
                    <cylinderGeometry args={[0.03, 0.05, 0.1, 12]} />
                    <meshStandardMaterial color="#111" />
                </mesh>
                <Sign text="طفاية حريق" bg="#dc2626" position={[0, 1.2, 0.12]} rotation={[0, Math.PI, 0]} width={0.7} />
            </group>
            <PeriodicPoster position={[X - 0.01, 1.85, 3.1]} rotation={[0, -Math.PI / 2, 0]} />
            <SafetyPoster position={[0, 1.75, -Z + 0.01]} />
            {UNITS.map((u) => (
                <ShelfUnit key={u.shelf} u={u} />
            ))}
            <SinkCounter />
            <FumeHood />
        </group>
    )
}

function SinkCounter() {
    return (
        <group position={[6.45, 0, 0]}>
            <mesh position={[0, 0.42, 0]} material={cabinet} castShadow receiveShadow>
                <boxGeometry args={[0.95, 0.84, 3.1]} />
            </mesh>
            <mesh position={[0, 0.88, 0]} material={dark} receiveShadow>
                <boxGeometry args={[1.0, 0.06, 3.2]} />
            </mesh>
            {/* basin */}
            <group userData={{ inter: "sink" }}>
                <mesh position={[-0.05, 0.86, 0]}>
                    <boxGeometry args={[0.6, 0.08, 0.7]} />
                    <meshStandardMaterial color="#cbd5e1" metalness={0.8} roughness={0.25} />
                </mesh>
                <mesh position={[-0.05, 0.905, 0]}>
                    <boxGeometry args={[0.52, 0.01, 0.62]} />
                    <meshStandardMaterial color="#64748b" metalness={0.8} roughness={0.3} />
                </mesh>
                {/* tap */}
                <mesh position={[0.32, 1.05, 0]}>
                    <cylinderGeometry args={[0.018, 0.018, 0.3, 12]} />
                    <meshStandardMaterial color="#e5e7eb" metalness={0.95} roughness={0.1} />
                </mesh>
                <mesh position={[0.2, 1.2, 0]} rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry args={[0.014, 0.014, 0.25, 12]} />
                    <meshStandardMaterial color="#e5e7eb" metalness={0.95} roughness={0.1} />
                </mesh>
            </group>
            <Sign text="الحوض: فضّي البيكر هنا" bg="#0369a1" position={[0.46, 1.65, 0]} rotation={[0, -Math.PI / 2, 0]} width={1.2} />
            {/* eye wash */}
            <Sign text="غسيل العين" bg="#16a34a" position={[0.46, 1.65, 1.2]} rotation={[0, -Math.PI / 2, 0]} width={0.8} />
        </group>
    )
}

function FumeHood() {
    return (
        <group position={[6.45, 0, -3.75]}>
            <mesh position={[0, 0.42, 0]} material={cabinet} castShadow>
                <boxGeometry args={[1.0, 0.84, 2.0]} />
            </mesh>
            <mesh position={[0.05, 1.55, 0]}>
                <boxGeometry args={[0.9, 1.4, 1.95]} />
                <meshStandardMaterial color="#cbd5e1" roughness={0.5} side={THREE.BackSide} />
            </mesh>
            <mesh position={[-0.42, 1.4, 0]} rotation={[0, Math.PI / 2, 0]}>
                <planeGeometry args={[1.9, 0.9]} />
                <meshPhysicalMaterial color="#cfe8ff" transparent opacity={0.25} roughness={0.05} />
            </mesh>
            <mesh position={[0, 2.35, 0]} material={cabinet}>
                <boxGeometry args={[1.0, 0.2, 2.0]} />
            </mesh>
            <Sign text="خزانة الغازات" bg="#334155" position={[-0.51, 2.35, 0]} rotation={[0, -Math.PI / 2, 0]} width={0.95} />
        </group>
    )
}
