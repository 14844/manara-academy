"use client"

import { useEffect, useMemo, useRef, type MutableRefObject } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import { Html, OrbitControls, Stars, useTexture } from "@react-three/drei"
import * as THREE from "three"
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib"
import {
    BODIES, BODY, PLANETS, helioLongitude, moonLongitude, skyDirection, siderealAngle,
    OBSERVER, type Body, type BodyId,
} from "./bodies"

/* ====================== shared ====================== */

export interface SimClock {
    /** days since J2000 */
    days: MutableRefObject<number>
    /** simulated days per real second */
    speed: MutableRefObject<number>
}

/** Advances the simulated clock (one per Canvas). */
export function ClockTicker({ clock }: { clock: SimClock }) {
    useFrame((_, dt) => {
        clock.days.current += Math.min(dt, 0.25) * clock.speed.current
    })
    return null
}

const ALL_TEXTURES = [...BODIES.map((b) => b.tex), "/textures/planets/saturn_ring.png"]

/** Loads every texture once with correct colour space (this is what keeps colours vivid, not washed out). */
function usePlanetTextures(): Record<string, THREE.Texture> {
    const list = useTexture(ALL_TEXTURES) as THREE.Texture[]
    const { gl } = useThree()
    return useMemo(() => {
        const map: Record<string, THREE.Texture> = {}
        const aniso = Math.min(8, gl.capabilities.getMaxAnisotropy())
        list.forEach((t, i) => {
            t.colorSpace = THREE.SRGBColorSpace
            t.anisotropy = aniso
            t.needsUpdate = true
            map[ALL_TEXTURES[i]] = t
        })
        return map
    }, [list, gl])
}

/** Soft glowing rim (atmosphere) — fresnel shader, additive. */
function Atmosphere({ radius, color, strength }: { radius: number; color: string; strength: number }) {
    const material = useMemo(
        () =>
            new THREE.ShaderMaterial({
                uniforms: { uColor: { value: new THREE.Color(color) }, uStrength: { value: strength } },
                vertexShader: `
                    varying vec3 vN; varying vec3 vV;
                    void main(){
                        vec4 mv = modelViewMatrix * vec4(position,1.0);
                        vN = normalize(normalMatrix * normal);
                        vV = normalize(-mv.xyz);
                        gl_Position = projectionMatrix * mv;
                    }`,
                fragmentShader: `
                    uniform vec3 uColor; uniform float uStrength;
                    varying vec3 vN; varying vec3 vV;
                    void main(){
                        float f = pow(1.0 - max(dot(vN, vV), 0.0), 2.6);
                        gl_FragColor = vec4(uColor * f * uStrength, f);
                    }`,
                transparent: true,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
            }),
        [color, strength],
    )
    useEffect(() => () => material.dispose(), [material])
    return (
        <mesh scale={1.08}>
            <sphereGeometry args={[radius, 48, 32]} />
            <primitive object={material} attach="material" />
        </mesh>
    )
}

/** Radial glow sprite (sun). */
function useGlowTexture() {
    return useMemo(() => {
        const c = document.createElement("canvas")
        c.width = c.height = 256
        const ctx = c.getContext("2d")!
        const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128)
        g.addColorStop(0, "rgba(255,240,200,1)")
        g.addColorStop(0.25, "rgba(255,190,90,0.75)")
        g.addColorStop(0.6, "rgba(255,130,40,0.18)")
        g.addColorStop(1, "rgba(255,120,40,0)")
        ctx.fillStyle = g
        ctx.fillRect(0, 0, 256, 256)
        const t = new THREE.CanvasTexture(c)
        t.colorSpace = THREE.SRGBColorSpace
        return t
    }, [])
}

function SaturnRing({ radius, tex }: { radius: number; tex: THREE.Texture }) {
    const geo = useMemo(() => {
        const inner = radius * 1.25
        const outer = radius * 2.3
        const g = new THREE.RingGeometry(inner, outer, 160, 1)
        const pos = g.attributes.position
        const uv = g.attributes.uv
        const v = new THREE.Vector3()
        for (let i = 0; i < pos.count; i++) {
            v.fromBufferAttribute(pos, i)
            uv.setXY(i, (v.length() - inner) / (outer - inner), 0.5)
        }
        return g
    }, [radius])
    useEffect(() => () => geo.dispose(), [geo])
    return (
        <mesh geometry={geo} rotation={[-Math.PI / 2, 0, 0]}>
            <meshStandardMaterial map={tex} side={THREE.DoubleSide} transparent opacity={0.95} depthWrite={false} roughness={0.8} />
        </mesh>
    )
}

/** Spin per frame: real rate, capped so it never blurs (max one turn per 1.5 s). */
function spinStep(rotHours: number, dtDays: number, dt: number) {
    const real = (2 * Math.PI * dtDays * 24) / rotHours
    const cap = (2 * Math.PI * dt) / 1.5
    return Math.max(-cap, Math.min(cap, real))
}

/* ====================== solar system ====================== */

function Label({ text, color, onClick, active }: { text: string; color: string; onClick: () => void; active: boolean }) {
    return (
        <Html center zIndexRange={[20, 0]} style={{ pointerEvents: "auto" }}>
            <button
                onClick={(e) => { e.stopPropagation(); onClick() }}
                className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-bold shadow-md transition ${active ? "bg-white text-slate-900 ring-2" : "bg-slate-900/70 text-white hover:bg-white hover:text-slate-900"}`}
                style={{ borderColor: color, ...(active ? { boxShadow: `0 0 0 2px ${color}` } : {}) }}
            >
                <span className="inline-block w-2 h-2 rounded-full me-1 align-middle" style={{ background: color }} />
                {text}
            </button>
        </Html>
    )
}

function OrbitRing({ radius, color, active }: { radius: number; color: string; active: boolean }) {
    const obj = useMemo(() => {
        const pts: THREE.Vector3[] = []
        for (let i = 0; i < 256; i++) {
            const a = (i / 256) * Math.PI * 2
            pts.push(new THREE.Vector3(Math.cos(a) * radius, 0, -Math.sin(a) * radius))
        }
        const geo = new THREE.BufferGeometry().setFromPoints(pts)
        const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.4 })
        return new THREE.LineLoop(geo, mat)
    }, [radius, color])
    useEffect(() => {
        ;(obj.material as THREE.LineBasicMaterial).opacity = active ? 0.95 : 0.4
    }, [obj, active])
    useEffect(() => () => { obj.geometry.dispose(); (obj.material as THREE.Material).dispose() }, [obj])
    return <primitive object={obj} />
}

interface PlanetProps {
    body: Body
    tex: Record<string, THREE.Texture>
    clock: SimClock
    selected: BodyId | null
    onSelect: (id: BodyId) => void
    registry: MutableRefObject<Partial<Record<BodyId, THREE.Object3D>>>
    isAr: boolean
}

function Planet({ body, tex, clock, selected, onSelect, registry, isAr }: PlanetProps) {
    const group = useRef<THREE.Group>(null)
    const spin = useRef<THREE.Mesh>(null)
    const isSel = selected === body.id

    useEffect(() => {
        if (group.current) registry.current[body.id] = group.current
    }, [body.id, registry])

    useFrame((_, dt) => {
        const d = clock.days.current
        if (group.current) {
            if (body.id === "moon") {
                const earth = registry.current.earth
                const a = moonLongitude(d)
                if (earth) group.current.position.set(earth.position.x + Math.cos(a) * 2.4, 0, earth.position.z - Math.sin(a) * 2.4)
            } else if (body.dist > 0) {
                const a = helioLongitude(body, d)
                group.current.position.set(Math.cos(a) * body.dist, 0, -Math.sin(a) * body.dist)
            }
        }
        if (spin.current) spin.current.rotation.y += spinStep(body.rotHours, Math.min(dt, 0.1) * clock.speed.current, dt)
    })

    const isSun = body.id === "sun"
    return (
        <>
            {body.dist > 0 && <OrbitRing radius={body.dist} color={body.color} active={isSel} />}
            <group ref={group}>
                <group position={[0, body.radius + (isSun ? 1.2 : 0.55), 0]}>
                    <Label text={isAr ? body.ar : body.en} color={body.color} active={isSel} onClick={() => onSelect(body.id)} />
                </group>
                <group rotation={[0, 0, (body.tiltDeg * Math.PI) / 180]}>
                    <mesh
                        ref={spin}
                        onClick={(e) => { e.stopPropagation(); onSelect(body.id) }}
                        onPointerOver={() => { document.body.style.cursor = "pointer" }}
                        onPointerOut={() => { document.body.style.cursor = "" }}
                    >
                        <sphereGeometry args={[body.radius, isSun ? 64 : 72, isSun ? 48 : 48]} />
                        {isSun ? (
                            <meshBasicMaterial map={tex[body.tex]} toneMapped={false} />
                        ) : (
                            <meshStandardMaterial map={tex[body.tex]} roughness={0.9} metalness={0} />
                        )}
                    </mesh>
                    {body.atmo && <Atmosphere radius={body.radius} color={body.atmo.color} strength={body.atmo.strength} />}
                    {body.id === "saturn" && <SaturnRing radius={body.radius} tex={tex["/textures/planets/saturn_ring.png"]} />}
                    {isSel && !isSun && (
                        <mesh>
                            <cylinderGeometry args={[0.012 * body.radius + 0.004, 0.012 * body.radius + 0.004, body.radius * 3, 8]} />
                            <meshBasicMaterial color="#ffffff" transparent opacity={0.7} />
                        </mesh>
                    )}
                </group>
            </group>
        </>
    )
}

function Sun({ tex, clock, selected, onSelect, registry, isAr }: Omit<PlanetProps, "body">) {
    const glow = useGlowTexture()
    return (
        <group>
            <Planet body={BODY.sun} tex={tex} clock={clock} selected={selected} onSelect={onSelect} registry={registry} isAr={isAr} />
            <sprite scale={[30, 30, 1]}>
                <spriteMaterial map={glow} blending={THREE.AdditiveBlending} depthWrite={false} transparent toneMapped={false} />
            </sprite>
            {/* the Sun lights every planet (decay 0 = same brightness at any distance, so far planets stay vivid) */}
            <pointLight intensity={2.6} decay={0} color="#fff6e8" />
        </group>
    )
}

/** Follows the selected body with the camera; flies smoothly when the selection changes. */
function CameraRig({ selected, registry, controls }: {
    selected: BodyId | null
    registry: MutableRefObject<Partial<Record<BodyId, THREE.Object3D>>>
    controls: MutableRefObject<OrbitControlsImpl | null>
}) {
    const { camera } = useThree()
    const flying = useRef(0)
    const tmp = useMemo(() => new THREE.Vector3(), [])
    const delta = useMemo(() => new THREE.Vector3(), [])
    const dir = useMemo(() => new THREE.Vector3(), [])

    useEffect(() => {
        flying.current = 1.6
        const c = controls.current
        if (c) {
            const r = selected ? BODY[selected].radius : 0
            c.minDistance = selected ? r * 1.6 : 8
            c.maxDistance = selected ? Math.max(r * 30, 40) : 260
        }
    }, [selected, controls])

    useFrame((_, dtRaw) => {
        const c = controls.current
        if (!c) return
        const dt = Math.min(dtRaw, 0.1)
        if (selected && registry.current[selected]) registry.current[selected]!.getWorldPosition(tmp)
        else tmp.set(0, 0, 0)
        delta.copy(tmp).sub(c.target)
        if (flying.current > 0) {
            const k = 1 - Math.exp(-dt * 3.5)
            c.target.addScaledVector(delta, k)
            camera.position.addScaledVector(delta, k)
            const want = selected ? BODY[selected].radius * (selected === "sun" ? 4 : 4.2) + (selected === "saturn" ? 3 : 0) : 110
            dir.copy(camera.position).sub(c.target)
            const dist = dir.length()
            dir.setLength(dist + (want - dist) * k)
            camera.position.copy(c.target).add(dir)
            flying.current -= dt
        } else {
            c.target.add(delta)
            camera.position.add(delta)
        }
        c.update()
    })
    return null
}

export function SystemScene({ clock, selected, onSelect, isAr }: {
    clock: SimClock
    selected: BodyId | null
    onSelect: (id: BodyId) => void
    isAr: boolean
}) {
    const tex = usePlanetTextures()
    const registry = useRef<Partial<Record<BodyId, THREE.Object3D>>>({})
    const controls = useRef<OrbitControlsImpl | null>(null)

    return (
        <>
            <ClockTicker clock={clock} />
            <color attach="background" args={["#050b1f"]} />
            <ambientLight intensity={0.32} />
            <hemisphereLight args={["#bcd7ff", "#1a1030", 0.25]} />
            <Stars radius={400} depth={80} count={6000} factor={5} saturation={0.4} fade speed={0.3} />
            <Sun tex={tex} clock={clock} selected={selected} onSelect={onSelect} registry={registry} isAr={isAr} />
            {PLANETS.map((b) => (
                <Planet key={b.id} body={b} tex={tex} clock={clock} selected={selected} onSelect={onSelect} registry={registry} isAr={isAr} />
            ))}
            <Planet body={BODY.moon} tex={tex} clock={clock} selected={selected} onSelect={onSelect} registry={registry} isAr={isAr} />
            <OrbitControls ref={controls} enablePan={false} enableDamping dampingFactor={0.08} zoomSpeed={0.9} rotateSpeed={0.6} />
            <CameraRig selected={selected} registry={registry} controls={controls} />
        </>
    )
}

/* ====================== inside (cutaway) ====================== */

export function InsideScene({ bodyId, isAr }: { bodyId: BodyId; isAr: boolean }) {
    const tex = usePlanetTextures()
    const body = BODY[bodyId]
    const R = 3
    const shellTex = useMemo(() => {
        const t = tex[body.tex].clone()
        t.repeat.set(0.75, 1)
        t.wrapS = THREE.RepeatWrapping
        t.needsUpdate = true
        return t
    }, [tex, body.tex])
    const spin = useRef<THREE.Group>(null)
    useFrame((_, dt) => {
        if (spin.current) spin.current.rotation.y += dt * 0.05
    })

    const layers = body.layers
    const isSun = bodyId === "sun"
    return (
        <>
            <color attach="background" args={["#0a1330"]} />
            <ambientLight intensity={0.85} />
            <directionalLight position={[-6, 6, -4]} intensity={1.6} />
            <directionalLight position={[5, -2, 6]} intensity={0.5} />
            <Stars radius={120} depth={40} count={2500} factor={3} fade />
            <group ref={spin} rotation={[0.25, 0, 0]}>
                {/* outer surface with a quarter (x<0, z<0) cut away */}
                <mesh>
                    <sphereGeometry args={[R, 96, 64, 0, Math.PI * 1.5]} />
                    {isSun ? <meshBasicMaterial map={shellTex} toneMapped={false} /> : <meshStandardMaterial map={shellTex} roughness={0.9} />}
                </mesh>
                {/* flat cut faces: one coloured half-disc per layer on each cut plane */}
                {layers.map((l, i) => {
                    const r = R * l.r
                    const off = 0.004 * (i + 1)
                    const mat = (
                        <meshStandardMaterial
                            color={l.color}
                            emissive={l.color}
                            emissiveIntensity={isSun ? 0.9 : i === layers.length - 1 ? 0.45 : 0.15}
                            side={THREE.DoubleSide}
                            roughness={0.7}
                            polygonOffset
                            polygonOffsetFactor={-i}
                        />
                    )
                    return (
                        <group key={l.en}>
                            <mesh position={[0, 0, -off]}>
                                <circleGeometry args={[r, 96, Math.PI / 2, Math.PI]} />
                                {mat}
                            </mesh>
                            <mesh position={[-off, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
                                <circleGeometry args={[r, 96, -Math.PI / 2, Math.PI]} />
                                {mat}
                            </mesh>
                        </group>
                    )
                })}
                {/* layer labels on the first cut face */}
                {layers.map((l, i) => {
                    const inner = i + 1 < layers.length ? layers[i + 1].r : 0
                    const mid = i === 0 ? l.r : (l.r + inner) / 2
                    // spread labels along the upper-left diagonal of the cut face so they don't pile up
                    const a = (140 * Math.PI) / 180
                    return (
                        <group key={`lbl-${l.en}`} position={[R * mid * Math.cos(a), R * mid * Math.sin(a), -0.05]}>
                            <Html center zIndexRange={[20, 0]}>
                                <span className="whitespace-nowrap rounded-full bg-white/95 px-2 py-0.5 text-[11px] font-bold text-slate-900 shadow" style={{ boxShadow: `0 0 0 2px ${l.color}` }}>
                                    {isAr ? l.ar : l.en}
                                </span>
                            </Html>
                        </group>
                    )
                })}
            </group>
            <OrbitControls enablePan={false} enableDamping minDistance={R * 1.4} maxDistance={R * 6} target={[0, 0, 0]} />
        </>
    )
}

/* ====================== sky from Earth ====================== */

export interface SkyControl {
    fov: MutableRefObject<number>
    /** body to turn towards (cleared once reached) */
    lookAt: MutableRefObject<BodyId | null>
}

const SKY_R = 200

function skySky(sunDir: THREE.Vector3) {
    return new THREE.ShaderMaterial({
        uniforms: { uDay: { value: 1 }, uSun: { value: sunDir } },
        vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `
            uniform float uDay; uniform vec3 uSun; varying vec3 vD;
            void main(){
                vec3 d = normalize(vD);
                float h = clamp(d.y, 0.0, 1.0);
                vec3 top = mix(vec3(0.04,0.09,0.24), vec3(0.16,0.47,0.86), uDay);
                vec3 hor = mix(vec3(0.16,0.25,0.46), vec3(0.72,0.86,1.0), uDay);
                vec3 col = mix(hor, top, pow(h, 0.55));
                float dusk = 1.0 - abs(uDay * 2.0 - 1.0);
                float sg = pow(max(dot(d, normalize(uSun)), 0.0), 10.0);
                col += vec3(1.0,0.45,0.15) * dusk * pow(1.0 - h, 3.0) * 0.8;
                col += vec3(1.0,0.85,0.6) * sg * 0.6 * max(uDay, dusk);
                gl_FragColor = vec4(col, 1.0);
            }`,
        side: THREE.BackSide,
        depthWrite: false,
    })
}

function SkyBody({ body, tex, clock, glow, dayRef, isAr, onPick }: {
    body: Body
    tex: Record<string, THREE.Texture>
    clock: SimClock
    glow: THREE.Texture | null
    dayRef: MutableRefObject<number>
    isAr: boolean
    onPick: (id: BodyId) => void
}) {
    const group = useRef<THREE.Group>(null)
    const label = useRef<HTMLButtonElement>(null)
    const isSun = body.id === "sun"
    const isMoon = body.id === "moon"
    // exaggerated angular sizes so they're visible (zoom the "telescope" to see detail)
    const size = isSun ? 6 : isMoon ? 4.6 : body.id === "jupiter" || body.id === "saturn" ? 2.2 : 1.5

    useFrame(() => {
        const [x, y, z] = skyDirection(body.id, clock.days.current)
        if (group.current) {
            group.current.position.set(x * SKY_R, y * SKY_R, z * SKY_R)
            group.current.lookAt(0, 0, 0)
            // planets disappear in daylight (like the real sky); Sun and Moon stay
            group.current.visible = isSun || isMoon || dayRef.current < 0.45
        }
        if (label.current) {
            const show = y > -0.02 && (isSun || isMoon || dayRef.current < 0.45)
            label.current.style.display = show ? "" : "none"
        }
    })

    return (
        <group ref={group}>
            <mesh>
                <sphereGeometry args={[size, 48, 32]} />
                {isSun ? <meshBasicMaterial map={tex[body.tex]} toneMapped={false} /> : <meshStandardMaterial map={tex[body.tex]} roughness={1} />}
            </mesh>
            {body.id === "saturn" && (
                <group rotation={[0.45, 0, 0.2]}>
                    <SaturnRing radius={size} tex={tex["/textures/planets/saturn_ring.png"]} />
                </group>
            )}
            <group position={[0, -size - 2.5, 0]}>
                <Html center zIndexRange={[20, 0]} style={{ pointerEvents: "auto" }}>
                    <button
                        ref={label}
                        onClick={() => onPick(body.id)}
                        className="whitespace-nowrap rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-bold text-slate-900 shadow hover:bg-white"
                        style={{ boxShadow: `0 0 0 2px ${body.color}` }}
                    >
                        {isAr ? body.ar : body.en}
                    </button>
                </Html>
            </group>
            {isSun && glow && (
                <sprite scale={[34, 34, 1]}>
                    <spriteMaterial map={glow} blending={THREE.AdditiveBlending} depthWrite={false} transparent toneMapped={false} />
                </sprite>
            )}
        </group>
    )
}

function SkyLook({ ctl, clock }: { ctl: SkyControl; clock: SimClock }) {
    const { camera, gl } = useThree()
    const yaw = useRef(Math.PI) // facing south
    const pitch = useRef(0.32)
    const goal = useRef<{ yaw: number; pitch: number } | null>(null)

    useEffect(() => {
        const el = gl.domElement
        let down = false
        let lx = 0
        let ly = 0
        const onDown = (e: PointerEvent) => { down = true; lx = e.clientX; ly = e.clientY; goal.current = null; el.setPointerCapture(e.pointerId) }
        const onMove = (e: PointerEvent) => {
            if (!down) return
            const k = 0.0045 * (ctl.fov.current / 70)
            yaw.current += (e.clientX - lx) * k
            pitch.current = Math.max(-0.25, Math.min(1.5, pitch.current + (e.clientY - ly) * k))
            lx = e.clientX
            ly = e.clientY
        }
        const onUp = (e: PointerEvent) => { down = false; try { el.releasePointerCapture(e.pointerId) } catch {} }
        const onWheel = (e: WheelEvent) => {
            e.preventDefault()
            ctl.fov.current = Math.max(6, Math.min(85, ctl.fov.current * (e.deltaY > 0 ? 1.1 : 0.9)))
        }
        el.addEventListener("pointerdown", onDown)
        el.addEventListener("pointermove", onMove)
        el.addEventListener("pointerup", onUp)
        el.addEventListener("wheel", onWheel, { passive: false })
        return () => {
            el.removeEventListener("pointerdown", onDown)
            el.removeEventListener("pointermove", onMove)
            el.removeEventListener("pointerup", onUp)
            el.removeEventListener("wheel", onWheel)
        }
    }, [gl, ctl])

    useFrame((_, dtRaw) => {
        const dt = Math.min(dtRaw, 0.1)
        const id = ctl.lookAt.current
        if (id) {
            const [x, y, z] = skyDirection(id, clock.days.current)
            let ty = Math.atan2(-x, -z)
            // shortest way round
            while (ty - yaw.current > Math.PI) ty -= Math.PI * 2
            while (ty - yaw.current < -Math.PI) ty += Math.PI * 2
            goal.current = { yaw: ty, pitch: Math.max(-0.2, Math.asin(Math.max(-1, Math.min(1, y)))) }
            ctl.lookAt.current = null
        }
        if (goal.current) {
            const k = 1 - Math.exp(-dt * 3)
            yaw.current += (goal.current.yaw - yaw.current) * k
            pitch.current += (goal.current.pitch - pitch.current) * k
            if (Math.abs(goal.current.yaw - yaw.current) < 0.002 && Math.abs(goal.current.pitch - pitch.current) < 0.002) goal.current = null
        }
        const cam = camera as THREE.PerspectiveCamera
        cam.rotation.set(pitch.current, yaw.current, 0, "YXZ")
        cam.fov += (ctl.fov.current - cam.fov) * (1 - Math.exp(-dt * 6))
        cam.updateProjectionMatrix()
    })
    return null
}

export function SkyScene({ clock, ctl, isAr, onPick }: { clock: SimClock; ctl: SkyControl; isAr: boolean; onPick: (id: BodyId) => void }) {
    const tex = usePlanetTextures()
    const glow = useGlowTexture()
    const sunDir = useMemo(() => new THREE.Vector3(0, 1, 0), [])
    const dayRef = useRef(1)
    const skyMat = useMemo(() => skySky(sunDir), [sunDir])
    const sunLight = useRef<THREE.DirectionalLight>(null)
    const hemi = useRef<THREE.HemisphereLight>(null)
    const stars = useRef<THREE.Group>(null)
    const groundMat = useRef<THREE.MeshStandardMaterial>(null)
    const pole = useMemo(() => {
        const phi = (OBSERVER.latDeg * Math.PI) / 180
        return new THREE.Vector3(0, Math.sin(phi), -Math.cos(phi)).normalize()
    }, [])
    const hills = useMemo(() => {
        const out: { x: number; z: number; h: number; r: number }[] = []
        let seed = 7
        const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
        for (let i = 0; i < 46; i++) {
            const a = rnd() * Math.PI * 2
            const dist = 160 + rnd() * 120
            out.push({ x: Math.cos(a) * dist, z: Math.sin(a) * dist, h: 6 + rnd() * 16, r: 18 + rnd() * 30 })
        }
        return out
    }, [])
    useEffect(() => () => skyMat.dispose(), [skyMat])

    useFrame(() => {
        const d = clock.days.current
        const [x, y, z] = skyDirection("sun", d)
        sunDir.set(x, y, z)
        const day = THREE.MathUtils.smoothstep(y, -0.18, 0.12)
        dayRef.current = day
        skyMat.uniforms.uDay.value = day
        // Constant-strength sunlight from the Sun's real direction: it always lights the Moon/planets
        // (so phases look right), while the ground goes dark by itself once the Sun is below the horizon.
        if (sunLight.current) sunLight.current.position.set(x * 100, y * 100, z * 100)
        if (hemi.current) hemi.current.intensity = 0.25 + 0.9 * day
        if (groundMat.current) groundMat.current.color.setRGB(0.18 + 0.12 * day, 0.3 + 0.2 * day, 0.16 + 0.08 * day)
        if (stars.current) {
            stars.current.quaternion.setFromAxisAngle(pole, -siderealAngle(d))
            stars.current.visible = day < 0.4
        }
    })

    return (
        <>
            <ClockTicker clock={clock} />
            <mesh renderOrder={-1} material={skyMat}>
                <sphereGeometry args={[450, 48, 32]} />
            </mesh>
            <group ref={stars}>
                <Stars radius={300} depth={40} count={7000} factor={6} saturation={0.3} fade speed={0} />
            </group>
            <hemisphereLight ref={hemi} args={["#cfe4ff", "#3a5a2a", 0.6]} />
            <directionalLight ref={sunLight} intensity={3} color="#fff4e0" />
            <ambientLight intensity={0.12} />

            {/* ground + distant hills */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -1.6, 0]}>
                <circleGeometry args={[600, 64]} />
                <meshStandardMaterial ref={groundMat} color="#4d7a3a" roughness={1} />
            </mesh>
            {hills.map((h, i) => (
                <mesh key={i} position={[h.x, -1.6 + h.h / 2, h.z]}>
                    <coneGeometry args={[h.r, h.h, 10]} />
                    <meshStandardMaterial color="#2f5226" roughness={1} />
                </mesh>
            ))}

            {/* compass */}
            {[
                { p: [0, 3, -120], ar: "شمال", en: "N" },
                { p: [120, 3, 0], ar: "شرق", en: "E" },
                { p: [0, 3, 120], ar: "جنوب", en: "S" },
                { p: [-120, 3, 0], ar: "غرب", en: "W" },
            ].map((c) => (
                <group key={c.en} position={c.p as [number, number, number]}>
                    <Html center zIndexRange={[10, 0]}>
                        <span className="rounded-md bg-amber-400 px-2 py-0.5 text-xs font-black text-slate-900 shadow">{isAr ? c.ar : c.en}</span>
                    </Html>
                </group>
            ))}

            {BODIES.filter((b) => b.id !== "earth").map((b) => (
                <SkyBody key={b.id} body={b} tex={tex} clock={clock} glow={b.id === "sun" ? glow : null} dayRef={dayRef} isAr={isAr} onPick={onPick} />
            ))}
            <SkyLook ctl={ctl} clock={clock} />
        </>
    )
}
