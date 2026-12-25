"use client"

import { useEffect, useMemo, useRef } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import { EffectComposer, Bloom, Vignette, ToneMapping } from "@react-three/postprocessing"
import { ToneMappingMode } from "postprocessing"
import * as THREE from "three"
import { CAPACITY, LabSim, REAGENT } from "./chemistry"
import { BunsenFlame, FX_LAYER, FxProvider, setFxLayer, useFx, type FlameState } from "./effects"
import { JarModel, OBSTACLES, ROOM, Room, Jar, shelfSlots } from "./room"

export type Held = null | { kind: "reagent"; id: string } | { kind: "beaker" } | { kind: "splint" }
export type BeakerAt = "mat" | "burner" | "hand"
export type SplintState = "unlit" | "lit" | "ember"

export type InputState = {
    move: { x: number; y: number }
    locked: boolean
    requestLock?: () => void
    shake: number
    aimId: string | null
    touch: boolean
}

export type SceneProps = {
    sim: LabSim
    held: Held
    beakerAt: BeakerAt
    burnerOn: boolean
    goggles: boolean
    splint: SplintState
    paused: boolean
    input: React.MutableRefObject<InputState>
    flame: React.MutableRefObject<FlameState>
    onHover: (id: string | null) => void
    onInteract: (id: string) => void
    onPutBack: () => void
}

const TOP = 0.92
export const MAT_POS = new THREE.Vector3(-0.45, TOP, 0.28)
export const BURNER_POS = new THREE.Vector3(0.45, TOP, 0.28)
const BURNER_SCALE = 1.4
const GAUZE_Y = 0.235
const BR = 0.072 // beaker radius (drawn a bit larger than life so it reads well in first person)
const BH = 0.18 // beaker height

// ---------------- bench ----------------
function Bench({ burnerOn, goggles, flame }: { burnerOn: boolean; goggles: boolean; flame: React.MutableRefObject<FlameState> }) {
    const gauzeTex = useMemo(() => {
        const c = document.createElement("canvas")
        c.width = c.height = 64
        const ctx = c.getContext("2d")!
        ctx.strokeStyle = "#9ca3af"
        ctx.lineWidth = 2
        for (let i = 0; i <= 64; i += 8) {
            ctx.beginPath()
            ctx.moveTo(i, 0)
            ctx.lineTo(i, 64)
            ctx.moveTo(0, i)
            ctx.lineTo(64, i)
            ctx.stroke()
        }
        ctx.fillStyle = "rgba(240,240,240,0.9)"
        ctx.beginPath()
        ctx.arc(32, 32, 14, 0, Math.PI * 2)
        ctx.fill()
        const t = new THREE.CanvasTexture(c)
        t.colorSpace = THREE.SRGBColorSpace
        return t
    }, [])
    useEffect(() => () => gauzeTex.dispose(), [gauzeTex])
    const metal = { color: "#9ca3af", metalness: 0.85, roughness: 0.3 }
    return (
        <group>
            {/* island */}
            <mesh position={[0, 0.42, 0]} castShadow receiveShadow>
                <boxGeometry args={[3.6, 0.84, 1.4]} />
                <meshStandardMaterial color="#e9edf1" roughness={0.6} />
            </mesh>
            {[-1.35, -0.45, 0.45, 1.35].map((x) => (
                <mesh key={x} position={[x, 0.45, 0.705]}>
                    <boxGeometry args={[0.86, 0.74, 0.01]} />
                    <meshStandardMaterial color="#d7dde3" roughness={0.5} />
                </mesh>
            ))}
            <mesh position={[0, TOP - 0.03, 0]} castShadow receiveShadow>
                <boxGeometry args={[3.7, 0.06, 1.5]} />
                <meshStandardMaterial color="#2b3440" roughness={0.45} />
            </mesh>
            {/* heat mat */}
            <group position={MAT_POS} userData={{ inter: "mat" }}>
                <mesh position={[0, 0.004, 0]} receiveShadow>
                    <boxGeometry args={[0.3, 0.008, 0.3]} />
                    <meshStandardMaterial color="#cfccc4" roughness={0.9} />
                </mesh>
            </group>
            {/* Bunsen burner + tripod */}
            <group position={BURNER_POS} scale={BURNER_SCALE} userData={{ inter: "burner" }}>
                <mesh position={[0, 0.008, 0]} castShadow>
                    <cylinderGeometry args={[0.045, 0.055, 0.016, 24]} />
                    <meshStandardMaterial color="#1f2937" metalness={0.5} roughness={0.4} />
                </mesh>
                <mesh position={[0, 0.085, 0]} castShadow>
                    <cylinderGeometry args={[0.011, 0.012, 0.15, 16]} />
                    <meshStandardMaterial {...metal} />
                </mesh>
                <mesh position={[0, 0.04, 0]}>
                    <cylinderGeometry args={[0.016, 0.016, 0.025, 16]} />
                    <meshStandardMaterial color="#b45309" metalness={0.7} roughness={0.3} />
                </mesh>
                {/* hose */}
                <mesh position={[0, 0.008, -0.22]} rotation={[Math.PI / 2, 0, 0]}>
                    <cylinderGeometry args={[0.007, 0.007, 0.38, 8]} />
                    <meshStandardMaterial color="#f97316" roughness={0.6} />
                </mesh>
                {/* tripod */}
                {[0, 1, 2].map((i) => {
                    const a = (i / 3) * Math.PI * 2
                    return (
                        <mesh key={i} position={[Math.cos(a) * 0.075, GAUZE_Y / 2, Math.sin(a) * 0.075]} rotation={[Math.sin(a) * 0.12, 0, -Math.cos(a) * 0.12]}>
                            <cylinderGeometry args={[0.004, 0.004, GAUZE_Y, 6]} />
                            <meshStandardMaterial color="#374151" metalness={0.6} />
                        </mesh>
                    )
                })}
                <mesh position={[0, GAUZE_Y - 0.004, 0]} rotation={[Math.PI / 2, 0, 0]}>
                    <torusGeometry args={[0.075, 0.004, 6, 32]} />
                    <meshStandardMaterial color="#374151" metalness={0.6} />
                </mesh>
                <mesh position={[0, GAUZE_Y, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                    <planeGeometry args={[0.17, 0.17]} />
                    <meshStandardMaterial map={gauzeTex} transparent alphaTest={0.3} side={THREE.DoubleSide} metalness={0.5} roughness={0.5} />
                </mesh>
                <mesh position={[0, 0.12, 0]} visible={false}>
                    <cylinderGeometry args={[0.09, 0.09, 0.26, 8]} />
                </mesh>
                <group position={[0, 0.19, 0]}>
                    <BunsenFlame on={burnerOn} state={flame} />
                </group>
                {/* gas valve knob */}
                <mesh position={[0, 0.02, 0.06]} rotation={[Math.PI / 2, 0, 0]}>
                    <cylinderGeometry args={[0.014, 0.014, 0.02, 12]} />
                    <meshStandardMaterial color={burnerOn ? "#22c55e" : "#ef4444"} emissive={burnerOn ? "#16a34a" : "#7f1d1d"} emissiveIntensity={0.6} />
                </mesh>
            </group>
            {/* wash bottle */}
            <group position={[-1.25, TOP, 0.3]} scale={1.2} userData={{ inter: "jar:water" }}>
                <JarModel r={REAGENT.water} />
                <mesh position={[0, 0.13, 0]} visible={false}>
                    <cylinderGeometry args={[0.07, 0.07, 0.28, 8]} />
                </mesh>
            </group>
            {/* splints cup */}
            <group position={[1.15, TOP, 0.3]} userData={{ inter: "splints" }}>
                <mesh position={[0, 0.05, 0]} castShadow>
                    <cylinderGeometry args={[0.035, 0.03, 0.1, 16]} />
                    <meshStandardMaterial color="#334155" roughness={0.5} />
                </mesh>
                {[-0.012, 0, 0.012, 0.006, -0.006].map((x, i) => (
                    <mesh key={i} position={[x, 0.13, (i % 2) * 0.01 - 0.005]} rotation={[0, 0, x * 3]}>
                        <cylinderGeometry args={[0.0025, 0.0025, 0.18, 6]} />
                        <meshStandardMaterial color="#d6b37a" roughness={0.9} />
                    </mesh>
                ))}
                <mesh position={[0, 0.1, 0]} visible={false}>
                    <cylinderGeometry args={[0.06, 0.06, 0.22, 8]} />
                </mesh>
            </group>
            {/* goggles */}
            <group position={[1.55, TOP + 0.02, 0.32]} visible={!goggles} userData={{ inter: "goggles" }}>
                {[-0.04, 0.04].map((x) => (
                    <mesh key={x} position={[x, 0, 0]} rotation={[Math.PI / 2, 0, 0]}>
                        <torusGeometry args={[0.032, 0.008, 8, 24]} />
                        <meshStandardMaterial color="#0ea5e9" roughness={0.4} />
                    </mesh>
                ))}
                {[-0.04, 0.04].map((x) => (
                    <mesh key={"l" + x} position={[x, 0, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                        <circleGeometry args={[0.03, 24]} />
                        <meshPhysicalMaterial color="#e0f2fe" transparent opacity={0.4} roughness={0.05} />
                    </mesh>
                ))}
                <mesh position={[0, 0, -0.035]}>
                    <boxGeometry args={[0.16, 0.006, 0.012]} />
                    <meshStandardMaterial color="#111" />
                </mesh>
                <mesh position={[0, 0, 0]} visible={false}>
                    <boxGeometry args={[0.2, 0.06, 0.12]} />
                </mesh>
            </group>
        </group>
    )
}

// ---------------- beaker ----------------
const gradTex = (() => {
    if (typeof document === "undefined") return null
    const c = document.createElement("canvas")
    c.width = 128
    c.height = 256
    const ctx = c.getContext("2d")!
    ctx.clearRect(0, 0, 128, 256)
    ctx.strokeStyle = "rgba(255,255,255,0.95)"
    ctx.fillStyle = "rgba(255,255,255,0.95)"
    ctx.font = "bold 22px Arial"
    ctx.lineWidth = 3
    for (let i = 1; i <= 4; i++) {
        const y = 256 - ((i * 100) / CAPACITY) * 0.92 * 256 - 2
        ctx.beginPath()
        ctx.moveTo(20, y)
        ctx.lineTo(70, y)
        ctx.stroke()
        ctx.fillText(String(i * 100), 76, y + 8)
        for (let k = 1; k < 5 && i < 5; k++) {
            const yy = y - ((k * 20) / CAPACITY) * 256 * 0.92
            ctx.beginPath()
            ctx.moveTo(20, yy)
            ctx.lineTo(42, yy)
            ctx.stroke()
        }
    }
    const t = new THREE.CanvasTexture(c)
    return t
})()

const MAX_PIECES = 40
const MAX_BUBBLES = 70

function BeakerModel({ sim, glowLight = true }: { sim: LabSim; glowLight?: boolean }) {
    const liquid = useRef<THREE.Mesh>(null)
    const liquidMat = useRef<THREE.MeshPhysicalMaterial>(null)
    const pieces = useRef<THREE.InstancedMesh>(null)
    const bubbles = useRef<THREE.InstancedMesh>(null)
    const foam = useRef<THREE.Group>(null)
    const foamCol = useRef<THREE.Mesh>(null)
    const foamCap = useRef<THREE.Mesh>(null)
    const light = useRef<THREE.PointLight>(null)
    const root = useRef<THREE.Group>(null)
    const fx = useFx()
    const tmpM = useMemo(() => new THREE.Matrix4(), [])
    const tmpC = useMemo(() => new THREE.Color(), [])
    const wp = useMemo(() => new THREE.Vector3(), [])
    const seeds = useMemo(() => Array.from({ length: MAX_PIECES }, () => [Math.random(), Math.random(), Math.random(), Math.random()]), [])
    const bseeds = useMemo(() => Array.from({ length: MAX_BUBBLES }, () => [Math.random(), Math.random(), Math.random()]), [])

    useFrame(({ clock }, dt) => {
        const t = clock.elapsedTime
        const vol = sim.volume()
        const h = Math.max(0.0001, (Math.min(vol, CAPACITY) / CAPACITY) * BH * 0.92)
        const hasLiquid = vol > 0.5
        if (liquid.current && liquidMat.current) {
            liquid.current.visible = hasLiquid
            liquid.current.scale.set(1, h, 1)
            liquid.current.position.y = 0.004 + h / 2
            const L = sim.liquid()
            liquidMat.current.color.setRGB(L.color[0], L.color[1], L.color[2])
            liquidMat.current.opacity = L.opacity
            // boiling / bubbling surface wobble
            const wob = sim.fx.bubbles * 0.004
            liquid.current.position.y += Math.sin(t * 30) * wob * 0.3
        }
        const surfaceY = hasLiquid ? 0.004 + h : 0.006

        // solid pieces
        if (pieces.current) {
            const list = sim.solids()
            let idx = 0
            for (const s of list) {
                const isFloater = (s.id === "na" || s.id === "k") && hasLiquid
                const n = Math.max(1, Math.min(isFloater ? 3 : 16, Math.round(s.grams * (isFloater ? 4 : 5))))
                const size = isFloater ? 0.006 + Math.min(0.012, s.grams * 0.012) : s.id === "cu" ? 0.006 : 0.0055
                tmpC.set(s.color)
                for (let k = 0; k < n && idx < MAX_PIECES; k++, idx++) {
                    const sd = seeds[idx]
                    let x: number, y: number, z: number
                    if (isFloater) {
                        const a = t * (1.5 + sd[0] * 2) + sd[1] * 6.28
                        const rr = BR * (0.35 + 0.4 * Math.abs(Math.sin(t * 0.7 + sd[2] * 5)))
                        x = Math.cos(a) * rr
                        z = Math.sin(a) * rr
                        y = surfaceY + 0.002
                    } else {
                        const a = sd[0] * Math.PI * 2
                        const rr = Math.sqrt(sd[1]) * BR * 0.8
                        x = Math.cos(a) * rr
                        z = Math.sin(a) * rr
                        y = 0.007 + sd[2] * 0.006
                    }
                    tmpM.makeRotationFromEuler(new THREE.Euler(sd[0] * 6, sd[1] * 6, sd[3] * 6))
                    tmpM.scale(new THREE.Vector3(size, size * (s.id === "mg" ? 0.3 : 1), size))
                    tmpM.setPosition(x, y, z)
                    pieces.current.setMatrixAt(idx, tmpM)
                    pieces.current.setColorAt(idx, tmpC)
                }
            }
            pieces.current.count = idx
            pieces.current.instanceMatrix.needsUpdate = true
            if (pieces.current.instanceColor) pieces.current.instanceColor.needsUpdate = true
        }

        // bubbles
        if (bubbles.current) {
            const n = hasLiquid ? Math.round(sim.fx.bubbles * MAX_BUBBLES) : 0
            for (let i = 0; i < n; i++) {
                const sd = bseeds[i]
                const speed = 0.04 + sd[2] * 0.06
                const p = ((t * speed) / Math.max(h, 0.01) + sd[1]) % 1
                const a = sd[0] * 6.28 + t * 0.5
                const rr = BR * 0.8 * Math.sqrt(sd[2])
                const s = 0.002 + sd[1] * 0.003
                tmpM.makeScale(s, s, s)
                tmpM.setPosition(Math.cos(a) * rr, 0.006 + p * (h - 0.004), Math.sin(a) * rr)
                bubbles.current.setMatrixAt(i, tmpM)
            }
            bubbles.current.count = n
            bubbles.current.instanceMatrix.needsUpdate = true
        }

        // foam (elephant toothpaste / volcano)
        if (foam.current && foamCol.current && foamCap.current) {
            const f = sim.fx.foam
            foam.current.visible = f > 0.01
            if (f > 0.01) {
                const inside = Math.min(f, 1) * (BH - surfaceY + 0.01)
                const over = Math.max(0, f - 1) * 0.12
                const colH = inside + over
                foamCol.current.scale.set(1, Math.max(0.001, colH), 1)
                foamCol.current.position.y = surfaceY + colH / 2
                foamCap.current.position.y = surfaceY + colH
                foamCap.current.scale.setScalar(1 + Math.sin(t * 3) * 0.03)
            }
        }

        // world-space emitters
        if (root.current) {
            root.current.getWorldPosition(wp)
            const fl = sim.fx.flame
            if (light.current) {
                light.current.intensity = fl * (0.35 + Math.random() * 0.25) + sim.fx.explosion * 12
                light.current.color.set(sim.fx.explosion > 0.05 ? "#ffb35c" : sim.fx.flameColor)
                light.current.position.y = surfaceY + 0.05
            }
            if (fl > 0.03) {
                const c = new THREE.Color(sim.fx.flameColor).multiplyScalar(1.5)
                const p = wp.clone()
                p.y += surfaceY + 0.01
                const a = t * 3
                p.x += Math.cos(a) * BR * 0.5
                p.z += Math.sin(a) * BR * 0.5
                fx.glow.emit(p, { count: Math.ceil(fl * 3), spread: 0.015, vel: [0, 0.22, 0], velJitter: 0.1, color: c, size: 0.016 * (0.6 + fl), life: 0.3, grow: -0.5, alpha: 0.7 })
                if (Math.random() < fl) fx.glow.emit(p, { count: 2, vel: [0, 0.5, 0], velJitter: 1.2, color: new THREE.Color(3, 2.2, 1), size: 0.006, life: 0.5, gravity: 1.5 })
                if (Math.random() < fl * 0.5) fx.smoke.emit(p, { spread: 0.02, vel: [0, 0.2, 0], velJitter: 0.05, color: new THREE.Color(0.9, 0.9, 0.9), size: 0.03, life: 2, alpha: 0.35, grow: 3 })
            }
            if (sim.fx.steam > 0.05 && Math.random() < sim.fx.steam * 0.8) {
                const p = wp.clone()
                p.y += BH
                fx.smoke.emit(p, { spread: BR * 1.2, vel: [0, 0.18, 0], velJitter: 0.05, color: new THREE.Color(1, 1, 1), size: 0.035, life: 2.2, alpha: 0.32 * sim.fx.steam, grow: 2.5 })
            }
            if (sim.fx.rain > 0.02 && hasLiquid) {
                for (let i = 0; i < 2; i++) {
                    if (Math.random() > sim.fx.rain) continue
                    const p = wp.clone()
                    p.y += 0.006 + Math.random() * h
                    p.x += (Math.random() - 0.5) * BR * 1.4
                    p.z += (Math.random() - 0.5) * BR * 1.4
                    fx.glow.emit(p, { vel: [0, -0.012, 0], velJitter: 0.006, color: new THREE.Color(2.4, 1.8, 0.3), size: 0.004, life: 2.2 })
                }
            }
            if (sim.fx.explosion > 0.9) {
                const p = wp.clone()
                p.y += 0.08
                fx.glow.emit(p, { count: 160, spread: 0.05, vel: [0, 0.8, 0], velJitter: 3.2, color: new THREE.Color(3, 1.6, 0.4), size: 0.05, life: 0.6, drag: 2, grow: 1 })
                fx.glow.emit(p, { count: 3, color: new THREE.Color(5, 3.5, 1.5), size: 0.6, life: 0.25 })
                fx.smoke.emit(p, { count: 40, spread: 0.1, vel: [0, 0.6, 0], velJitter: 0.8, color: new THREE.Color(0.35, 0.35, 0.35), size: 0.12, life: 3, alpha: 0.6, grow: 3, drag: 1.5 })
                fx.smoke.emit(p, { count: 50, spread: 0.05, vel: [0, 1.2, 0], velJitter: 2, color: new THREE.Color(0.75, 0.85, 1), size: 0.012, life: 1.2, gravity: 4 })
                sim.fx.explosion = 0.89
            }
        }
        void dt
    })

    return (
        <group ref={root}>
            {/* glass */}
            <mesh renderOrder={2}>
                <cylinderGeometry args={[BR, BR * 0.97, BH, 32, 1, true]} />
                <meshPhysicalMaterial color="#eaf6ff" transparent opacity={0.22} roughness={0.03} clearcoat={1} side={THREE.DoubleSide} depthWrite={false} />
            </mesh>
            <mesh position={[0, -BH / 2 + 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <circleGeometry args={[BR * 0.97, 32]} />
                <meshPhysicalMaterial color="#eaf6ff" transparent opacity={0.3} roughness={0.05} />
            </mesh>
            <mesh position={[0, BH / 2, 0]} rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[BR, 0.0018, 8, 40]} />
                <meshPhysicalMaterial color="#ffffff" transparent opacity={0.5} />
            </mesh>
            {gradTex && (
                <mesh>
                    <cylinderGeometry args={[BR + 0.0008, BR * 0.97 + 0.0008, BH, 32, 1, true, -0.5, 1]} />
                    <meshBasicMaterial map={gradTex} transparent depthWrite={false} />
                </mesh>
            )}
            {/* contents, measured from the beaker floor */}
            <group position={[0, -BH / 2, 0]}>
                <mesh ref={liquid} renderOrder={1}>
                    <cylinderGeometry args={[BR * 0.95, BR * 0.93, 1, 32]} />
                    <meshPhysicalMaterial ref={liquidMat} transparent roughness={0.08} clearcoat={0.6} depthWrite={false} />
                </mesh>
                <instancedMesh ref={pieces} args={[undefined, undefined, MAX_PIECES]} frustumCulled={false}>
                    <icosahedronGeometry args={[1, 0]} />
                    <meshStandardMaterial roughness={0.45} metalness={0.4} />
                </instancedMesh>
                <instancedMesh ref={bubbles} args={[undefined, undefined, MAX_BUBBLES]} frustumCulled={false}>
                    <sphereGeometry args={[1, 8, 6]} />
                    <meshStandardMaterial color="#ffffff" transparent opacity={0.6} roughness={0.1} />
                </instancedMesh>
                <group ref={foam} visible={false}>
                    <mesh ref={foamCol}>
                        <cylinderGeometry args={[BR * 0.93, BR * 0.93, 1, 24]} />
                        <meshStandardMaterial color="#fff8e1" roughness={1} />
                    </mesh>
                    <mesh ref={foamCap}>
                        <sphereGeometry args={[BR * 0.95, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
                        <meshStandardMaterial color="#fffbea" roughness={1} />
                    </mesh>
                </group>
                {glowLight && <pointLight ref={light} distance={2.5} decay={2} intensity={0} />}
            </group>
        </group>
    )
}

/** Foam / liquid spill on the bench after overflow or explosion. */
function Spill({ sim, at }: { sim: LabSim; at: THREE.Vector3 }) {
    const m = useRef<THREE.Mesh>(null)
    const mat = useRef<THREE.MeshStandardMaterial>(null)
    useFrame(() => {
        if (!m.current || !mat.current) return
        const s = Math.max(sim.fx.spill, Math.max(0, sim.fx.foam - 1) * 0.6)
        m.current.visible = s > 0.02
        m.current.scale.setScalar(0.05 + s * 0.25)
        mat.current.opacity = Math.min(0.85, s * 1.5)
    })
    return (
        <mesh ref={m} position={[at.x, TOP + 0.002, at.z]} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
            <circleGeometry args={[1, 32]} />
            <meshStandardMaterial ref={mat} color="#fff7d6" transparent roughness={0.3} />
        </mesh>
    )
}

// ---------------- held item (follows camera) ----------------
function HeldItem({ held, sim, splint }: { held: Held; sim: LabSim; splint: SplintState }) {
    const g = useRef<THREE.Group>(null)
    const tip = useRef<THREE.Group>(null)
    const { camera } = useThree()
    const fx = useFx()
    const wp = useMemo(() => new THREE.Vector3(), [])
    useFrame(({ clock }) => {
        if (!g.current) return
        g.current.position.copy(camera.position)
        g.current.quaternion.copy(camera.quaternion)
        setFxLayer(g.current)
        if (held?.kind === "splint" && tip.current && splint !== "unlit") {
            tip.current.getWorldPosition(wp)
            if (splint === "lit") {
                fx.glow.emit(wp, { count: 2, spread: 0.006, vel: [0, 0.18, 0], velJitter: 0.05, color: new THREE.Color(2.6, 1.4, 0.4), size: 0.018, life: 0.3, grow: -0.6 })
            } else if (Math.random() < 0.3) {
                fx.glow.emit(wp, { vel: [0, 0.05, 0], velJitter: 0.02, color: new THREE.Color(2, 0.5, 0.1), size: 0.008, life: 0.4 })
            }
        }
        void clock
    })
    if (!held) return null
    return (
        <group ref={g}>
            <group position={[0.22, -0.22, -0.45]} rotation={[0.1, -0.3, 0]}>
                {held.kind === "reagent" && (
                    <group scale={0.75} position={[0.04, -0.01, 0]}>
                        <JarModel r={REAGENT[held.id]} />
                    </group>
                )}
                {held.kind === "beaker" && (
                    <group position={[-0.02, -0.02, 0]} scale={0.9}>
                        <BeakerModel sim={sim} glowLight={false} />
                    </group>
                )}
                {held.kind === "splint" && (
                    <group rotation={[0.9, 0, 0.3]}>
                        <mesh>
                            <cylinderGeometry args={[0.003, 0.003, 0.22, 6]} />
                            <meshStandardMaterial color="#d6b37a" roughness={0.9} />
                        </mesh>
                        <group ref={tip} position={[0, 0.11, 0]}>
                            <mesh>
                                <sphereGeometry args={[0.004, 8, 6]} />
                                <meshStandardMaterial color={splint === "unlit" ? "#d6b37a" : "#ff6a00"} emissive={splint === "unlit" ? "#000000" : "#ff4500"} emissiveIntensity={splint === "lit" ? 4 : 2} toneMapped={false} />
                            </mesh>
                        </group>
                    </group>
                )}
            </group>
            <pointLight position={[0.2, -0.1, -0.4]} intensity={held.kind === "splint" && splint === "lit" ? 0.6 : 0} color="#ff9a3c" distance={1.5} />
        </group>
    )
}

// ---------------- player ----------------
const EYE = 1.65
const RADIUS = 0.3

type Box = [number, number, number, number]

function collides(x: number, z: number, room: { x: number; z: number }, obstacles: Box[]) {
    if (Math.abs(x) > room.x - RADIUS || Math.abs(z) > room.z - RADIUS) return true
    for (const [a, b, c, d] of obstacles) if (x > a - RADIUS && x < b + RADIUS && z > c - RADIUS && z < d + RADIUS) return true
    return false
}

export type PlayerProps = Pick<SceneProps, "paused" | "input" | "onHover" | "onInteract" | "onPutBack"> & {
    room?: { x: number; z: number }
    obstacles?: Box[]
    start?: [number, number, number, number] // x, z, yaw, pitch
    reach?: number
}

/** First-person walker shared by the 3D labs (WASD / drag-look / pointer lock / touch). */
export function Player({ paused, input, onHover, onInteract, onPutBack, room = ROOM, obstacles = OBSTACLES, start = [0, 1.55, 0, -0.5], reach = 2.8 }: PlayerProps) {
    const { camera, gl, scene } = useThree()
    const pos = useRef(new THREE.Vector3(start[0], EYE, start[1]))
    const yaw = useRef(start[2])
    const pitch = useRef(start[3])
    const keys = useRef(new Set<string>())
    const mouse = useRef<{ x: number; y: number } | null>(null)
    const zoom = useRef(false)
    const ray = useMemo(() => {
        const r = new THREE.Raycaster()
        r.layers.set(0)
        r.far = reach
        return r
    }, [reach])
    const lastHover = useRef<string | null>(null)
    const hoverTimer = useRef(0)
    const bob = useRef(0)
    const pausedRef = useRef(paused)
    pausedRef.current = paused
    const cb = useRef({ onHover, onInteract, onPutBack })
    cb.current = { onHover, onInteract, onPutBack }

    useEffect(() => {
        camera.layers.enable(FX_LAYER)    }, [camera])

    const pick = (ndc: THREE.Vector2) => {
        ray.setFromCamera(ndc, camera)
        const hits = ray.intersectObjects(scene.children, true)
        for (const h of hits) {
            let o: THREE.Object3D | null = h.object
            while (o) {
                if (o.userData?.inter) return o.userData.inter as string
                o = o.parent
            }
            // first solid hit without an id blocks the ray (walls, shelves)
            if ((h.object as THREE.Mesh).visible !== false) return null
        }
        return null
    }

    useEffect(() => {
        const el = gl.domElement
        const isTyping = (e: KeyboardEvent) => {
            const t = e.target as HTMLElement
            return t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)
        }
        const down = (e: KeyboardEvent) => {
            if (isTyping(e) || pausedRef.current) return
            const k = e.key.toLowerCase()
            if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright", "shift", "ص", "ش", "س", "ي"].includes(k)) {
                keys.current.add(k)
                if (k.startsWith("arrow")) e.preventDefault()
            }
            if (k === "e" || k === "ث") {
                const id = input.current.aimId
                if (id) cb.current.onInteract(id)
            }
            if (k === "q" || k === "ض") cb.current.onPutBack()
            if (k === "z" || k === "ئ") zoom.current = true
        }
        const up = (e: KeyboardEvent) => {
            const k = e.key.toLowerCase()
            keys.current.delete(k)
            if (k === "z" || k === "ئ") zoom.current = false
        }
        const blur = () => keys.current.clear()

        let drag: { x: number; y: number; t: number; moved: number; id: number; type: string } | null = null
        const pdown = (e: PointerEvent) => {
            if (pausedRef.current) return
            if (e.button === 2) {
                zoom.current = true
                return
            }
            input.current.touch = e.pointerType === "touch"
            drag = { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0, id: e.pointerId, type: e.pointerType }
            try {
                el.setPointerCapture(e.pointerId)
            } catch {}
        }
        const pmove = (e: PointerEvent) => {
            const r = el.getBoundingClientRect()
            if (e.pointerType === "mouse" && !input.current.locked) mouse.current = { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: -((e.clientY - r.top) / r.height) * 2 + 1 }
            if (input.current.locked) return
            if (drag && drag.id === e.pointerId) {
                const dx = e.clientX - drag.x
                const dy = e.clientY - drag.y
                drag.moved += Math.abs(dx) + Math.abs(dy)
                drag.x = e.clientX
                drag.y = e.clientY
                const k = e.pointerType === "touch" ? 0.006 : 0.004
                yaw.current += dx * k
                pitch.current = THREE.MathUtils.clamp(pitch.current + dy * k, -1.3, 1.2)
            }
        }
        const pup = (e: PointerEvent) => {
            if (e.button === 2) {
                zoom.current = false
                return
            }
            if (!drag || drag.id !== e.pointerId) return
            const click = drag.moved < 8 && performance.now() - drag.t < 500
            drag = null
            if (!click || pausedRef.current) return
            if (input.current.locked) {
                const id = input.current.aimId
                if (id) cb.current.onInteract(id)
                return
            }
            const r = el.getBoundingClientRect()
            const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
            const id = pick(ndc)
            if (id) cb.current.onInteract(id)
        }
        const mmove = (e: MouseEvent) => {
            if (!input.current.locked) return
            yaw.current -= e.movementX * 0.0022
            pitch.current = THREE.MathUtils.clamp(pitch.current - e.movementY * 0.0022, -1.3, 1.2)
        }
        const lockChange = () => {
            input.current.locked = document.pointerLockElement === el
            if (input.current.locked) mouse.current = null
        }
        const leave = () => {
            mouse.current = null
        }
        const ctx = (e: Event) => e.preventDefault()
        input.current.requestLock = () => {
            try {
                const p = el.requestPointerLock() as unknown as Promise<void> | undefined
                if (p && typeof p.catch === "function") p.catch(() => {})
            } catch {}
        }
        window.addEventListener("keydown", down)
        window.addEventListener("keyup", up)
        window.addEventListener("blur", blur)
        el.addEventListener("pointerdown", pdown)
        el.addEventListener("pointermove", pmove)
        el.addEventListener("pointerup", pup)
        el.addEventListener("pointerleave", leave)
        el.addEventListener("contextmenu", ctx)
        document.addEventListener("mousemove", mmove)
        document.addEventListener("pointerlockchange", lockChange)
        return () => {
            window.removeEventListener("keydown", down)
            window.removeEventListener("keyup", up)
            window.removeEventListener("blur", blur)
            el.removeEventListener("pointerdown", pdown)
            el.removeEventListener("pointermove", pmove)
            el.removeEventListener("pointerup", pup)
            el.removeEventListener("pointerleave", leave)
            el.removeEventListener("contextmenu", ctx)
            document.removeEventListener("mousemove", mmove)
            document.removeEventListener("pointerlockchange", lockChange)
            if (document.pointerLockElement === el) document.exitPointerLock()
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [gl, input])

    useEffect(() => {
        if (paused) {
            keys.current.clear()
            if (document.pointerLockElement === gl.domElement) document.exitPointerLock()
        }
    }, [paused, gl])

    useFrame((_, rawDt) => {
        const dt = Math.min(rawDt, 0.05)
        const k = keys.current
        let fx = 0
        let fz = 0
        if (!paused) {
            if (k.has("w") || k.has("arrowup") || k.has("ص")) fz += 1
            if (k.has("s") || k.has("arrowdown") || k.has("س")) fz -= 1
            if (k.has("d") || k.has("arrowright") || k.has("ي")) fx += 1
            if (k.has("a") || k.has("arrowleft") || k.has("ش")) fx -= 1
            fx += input.current.move.x
            fz += input.current.move.y
        }
        const len = Math.hypot(fx, fz)
        const moving = len > 0.05
        if (moving) {
            const speed = (k.has("shift") ? 3.6 : 2.1) * Math.min(1, len)
            fx /= Math.max(1, len)
            fz /= Math.max(1, len)
            const sin = Math.sin(yaw.current)
            const cos = Math.cos(yaw.current)
            // forward = (-sin, -cos), right = (cos, -sin)
            const dx = (-sin * fz + cos * fx) * speed * dt
            const dz = (-cos * fz - sin * fx) * speed * dt
            const p = pos.current
            if (!collides(p.x + dx, p.z, room, obstacles)) p.x += dx
            if (!collides(p.x, p.z + dz, room, obstacles)) p.z += dz
            bob.current += dt * speed * 4
        }
        const shake = input.current.shake
        input.current.shake = Math.max(0, shake - dt * 1.5)
        camera.position.set(
            pos.current.x + (Math.random() - 0.5) * shake * 0.08,
            EYE + (moving ? Math.sin(bob.current) * 0.018 : 0) + (Math.random() - 0.5) * shake * 0.08,
            pos.current.z,
        )
        camera.rotation.set(pitch.current, yaw.current, 0, "YXZ")
        const cam = camera as THREE.PerspectiveCamera
        const targetFov = zoom.current ? 28 : 70
        if (Math.abs(cam.fov - targetFov) > 0.1) {
            cam.fov += (targetFov - cam.fov) * Math.min(1, dt * 10)
            cam.updateProjectionMatrix()
        }

        // hover / aim (10 Hz)
        hoverTimer.current += rawDt
        if (hoverTimer.current > 0.1) {
            hoverTimer.current = 0
            const aim = input.current.locked || input.current.touch ? new THREE.Vector2(0, 0) : mouse.current ? new THREE.Vector2(mouse.current.x, mouse.current.y) : null
            const id = aim && !paused ? pick(aim) : null
            input.current.aimId = id
            if (id !== lastHover.current) {
                lastHover.current = id
                cb.current.onHover(id)
            }
        }
    })
    return null
}

// ---------------- sim driver ----------------
function SimTicker({ sim, heating, onTick }: { sim: LabSim; heating: boolean; onTick: (dt: number) => void }) {
    useFrame((_, dt) => {
        void sim
        void heating
        onTick(Math.min(dt, 0.1))
    })
    return null
}

// ---------------- composed scene ----------------
export function LabScene(props: SceneProps & { onTick: (dt: number) => void; quality: "high" | "low" }) {
    const { sim, held, beakerAt, burnerOn, goggles, splint, flame } = props
    const slots = useMemo(() => shelfSlots(), [])
    const heldJar = held?.kind === "reagent" ? held.id : null
    const beakerPos = beakerAt === "burner" ? new THREE.Vector3(BURNER_POS.x, BURNER_POS.y + GAUZE_Y * BURNER_SCALE + BH / 2 + 0.002, BURNER_POS.z) : new THREE.Vector3(MAT_POS.x, MAT_POS.y + 0.008 + BH / 2, MAT_POS.z)
    return (
        <>
            <color attach="background" args={["#dfe6ee"]} />
            <ambientLight intensity={0.45} />
            <hemisphereLight args={["#ffffff", "#b9b2a3", 0.75]} />
            <directionalLight
                position={[-4, 6, 3]}
                intensity={1.6}
                castShadow={props.quality === "high"}
                shadow-mapSize={[2048, 2048]}
                shadow-camera-left={-8}
                shadow-camera-right={8}
                shadow-camera-top={6}
                shadow-camera-bottom={-6}
                shadow-bias={-0.0004}
            />
            <pointLight position={[0, 2.9, 0]} intensity={6} distance={9} decay={1.6} color="#fffaf0" />
            <pointLight position={[-3.5, 2.9, -2.5]} intensity={4} distance={8} decay={1.6} color="#fffaf0" />
            <pointLight position={[3.5, 2.9, -2.5]} intensity={4} distance={8} decay={1.6} color="#fffaf0" />
            <FxProvider>
                <Room />
                {slots.map((s) => (
                    <Jar key={s.r.id} r={s.r} pos={s.pos} rotY={s.rotY} hidden={heldJar === s.r.id} />
                ))}
                <Bench burnerOn={burnerOn} goggles={goggles} flame={flame} />
                {beakerAt !== "hand" && (
                    <group position={beakerPos} userData={{ inter: "beaker" }}>
                        <BeakerModel sim={sim} />
                        <mesh visible={false}>
                            <cylinderGeometry args={[BR * 1.4, BR * 1.4, BH * 1.3, 8]} />
                        </mesh>
                    </group>
                )}
                <Spill sim={sim} at={beakerAt === "burner" ? BURNER_POS : MAT_POS} />
                <HeldItem held={held} sim={sim} splint={splint} />
                <Player paused={props.paused} input={props.input} onHover={props.onHover} onInteract={props.onInteract} onPutBack={props.onPutBack} />
                <SimTicker sim={sim} heating={beakerAt === "burner" && burnerOn} onTick={props.onTick} />
            </FxProvider>
            {props.quality === "high" && (
                <EffectComposer multisampling={0}>
                    <Bloom intensity={0.9} luminanceThreshold={1} luminanceSmoothing={0.2} mipmapBlur />
                    <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
                    <Vignette offset={0.3} darkness={goggles ? 0.55 : 0.25} />
                </EffectComposer>
            )}
        </>
    )
}
