"use client"

import { createContext, useContext, useEffect, useMemo, useRef } from "react"
import { useFrame } from "@react-three/fiber"
import * as THREE from "three"

/** Layer for things the interaction ray must ignore (particles, flames, held items). */
export const FX_LAYER = 1

export function setFxLayer(obj: THREE.Object3D) {
    obj.traverse((o) => o.layers.set(FX_LAYER))
}

// ---------------- particle system ----------------
const VERT = /* glsl */ `
attribute float aSize;
attribute float aAlpha;
attribute vec3 aColor;
varying float vAlpha;
varying vec3 vColor;
void main() {
  vAlpha = aAlpha;
  vColor = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * 900.0 / max(0.05, -mv.z);
  gl_Position = projectionMatrix * mv;
}`
const FRAG = /* glsl */ `
varying float vAlpha;
varying vec3 vColor;
uniform float uSoft;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float d = length(p) * 2.0;
  if (d > 1.0) discard;
  float a = pow(1.0 - d, uSoft) * vAlpha;
  gl_FragColor = vec4(vColor, a);
}`

export class Particles {
    max: number
    pos: Float32Array
    vel: Float32Array
    col: Float32Array
    size: Float32Array
    alpha: Float32Array
    life: Float32Array
    maxLife: Float32Array
    grow: Float32Array
    drag: Float32Array
    gravity: Float32Array
    geo: THREE.BufferGeometry
    points: THREE.Points
    private cursor = 0
    private baseSize: Float32Array
    private baseAlpha: Float32Array

    constructor(max: number, additive: boolean, soft = 1.6) {
        this.max = max
        this.baseAlpha = new Float32Array(max)
        this.pos = new Float32Array(max * 3)
        this.vel = new Float32Array(max * 3)
        this.col = new Float32Array(max * 3)
        this.size = new Float32Array(max)
        this.baseSize = new Float32Array(max)
        this.alpha = new Float32Array(max)
        this.life = new Float32Array(max)
        this.maxLife = new Float32Array(max)
        this.grow = new Float32Array(max)
        this.drag = new Float32Array(max)
        this.gravity = new Float32Array(max)
        this.geo = new THREE.BufferGeometry()
        this.geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3))
        this.geo.setAttribute("aColor", new THREE.BufferAttribute(this.col, 3))
        this.geo.setAttribute("aSize", new THREE.BufferAttribute(this.size, 1))
        this.geo.setAttribute("aAlpha", new THREE.BufferAttribute(this.alpha, 1))
        const mat = new THREE.ShaderMaterial({
            vertexShader: VERT,
            fragmentShader: FRAG,
            uniforms: { uSoft: { value: soft } },
            transparent: true,
            depthWrite: false,
            blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
            toneMapped: false,
        })
        this.points = new THREE.Points(this.geo, mat)
        this.points.frustumCulled = false
        this.points.layers.set(FX_LAYER)
        this.points.renderOrder = additive ? 10 : 9
    }

    emit(
        p: THREE.Vector3,
        o: {
            count?: number
            spread?: number
            vel?: [number, number, number]
            velJitter?: number
            color: THREE.Color
            size: number
            life: number
            alpha?: number
            grow?: number
            drag?: number
            gravity?: number
        },
    ) {
        const n = o.count ?? 1
        for (let k = 0; k < n; k++) {
            const i = this.cursor
            this.cursor = (this.cursor + 1) % this.max
            const s = o.spread ?? 0
            this.pos[i * 3] = p.x + (Math.random() - 0.5) * s
            this.pos[i * 3 + 1] = p.y + (Math.random() - 0.5) * s * 0.4
            this.pos[i * 3 + 2] = p.z + (Math.random() - 0.5) * s
            const j = o.velJitter ?? 0
            const v = o.vel ?? [0, 0, 0]
            this.vel[i * 3] = v[0] + (Math.random() - 0.5) * j
            this.vel[i * 3 + 1] = v[1] + (Math.random() - 0.5) * j
            this.vel[i * 3 + 2] = v[2] + (Math.random() - 0.5) * j
            this.col[i * 3] = o.color.r
            this.col[i * 3 + 1] = o.color.g
            this.col[i * 3 + 2] = o.color.b
            const sz = o.size * (0.7 + Math.random() * 0.6)
            this.baseSize[i] = sz
            this.size[i] = sz
            this.maxLife[i] = o.life * (0.7 + Math.random() * 0.6)
            this.life[i] = this.maxLife[i]
            this.baseAlpha[i] = o.alpha ?? 1
            this.alpha[i] = 0
            this.grow[i] = o.grow ?? 0
            this.drag[i] = o.drag ?? 0
            this.gravity[i] = o.gravity ?? 0
        }
    }

    update(dt: number) {
        for (let i = 0; i < this.max; i++) {
            if (this.life[i] <= 0) {
                this.alpha[i] = 0
                continue
            }
            this.life[i] -= dt
            const t = Math.max(0, this.life[i] / this.maxLife[i])
            const d = Math.max(0, 1 - this.drag[i] * dt)
            this.vel[i * 3] *= d
            this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * d - this.gravity[i] * dt
            this.vel[i * 3 + 2] *= d
            this.pos[i * 3] += this.vel[i * 3] * dt
            this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt
            this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt
            this.size[i] = this.baseSize[i] * (1 + this.grow[i] * (1 - t))
            this.alpha[i] = this.baseAlpha[i] * Math.min(1, t * 2.5) * Math.min(1, (1 - t) * 10 + 0.15)
        }
        for (const name of ["position", "aSize", "aAlpha", "aColor"]) this.geo.attributes[name].needsUpdate = true
    }
}

type Fx = { glow: Particles; smoke: Particles }
const FxCtx = createContext<Fx | null>(null)
export const useFx = () => useContext(FxCtx)!

export function FxProvider({ children }: { children: React.ReactNode }) {
    const fx = useMemo<Fx>(() => ({ glow: new Particles(1400, true, 1.8), smoke: new Particles(700, false, 1.2) }), [])
    useFrame((_, dt) => {
        const d = Math.min(dt, 0.05)
        fx.glow.update(d)
        fx.smoke.update(d)
    })
    useEffect(() => () => {
        fx.glow.geo.dispose()
        fx.smoke.geo.dispose()
    }, [fx])
    return (
        <FxCtx.Provider value={fx}>
            <primitive object={fx.glow.points} />
            <primitive object={fx.smoke.points} />
            {children}
        </FxCtx.Provider>
    )
}

// ---------------- Bunsen flame ----------------
const FLAME_VERT = /* glsl */ `
uniform float uTime;
uniform float uHeight;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vView;
void main() {
  vUv = uv;
  vec3 p = position;
  float h = uv.y;
  float f = sin(uTime * 23.0 + h * 9.0) * 0.5 + sin(uTime * 37.0 + h * 15.0) * 0.5;
  p.x += f * 0.0025 * h;
  p.z += cos(uTime * 29.0 + h * 11.0) * 0.0025 * h;
  p.y *= uHeight * (1.0 + 0.06 * sin(uTime * 31.0));
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vN = normalize(normalMatrix * normal);
  vView = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`
const FLAME_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uAlpha;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vView;
void main() {
  float rim = 1.0 - abs(dot(normalize(vN), vView));
  float core = pow(1.0 - rim, 1.5);
  float fade = smoothstep(0.0, 0.12, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
  float a = (0.35 + 0.65 * core) * fade * uAlpha;
  gl_FragColor = vec4(uColor * (0.6 + core), a);
}`

function makeFlameMat(color: THREE.Color, alpha: number) {
    return new THREE.ShaderMaterial({
        vertexShader: FLAME_VERT,
        fragmentShader: FLAME_FRAG,
        uniforms: { uTime: { value: 0 }, uColor: { value: color }, uAlpha: { value: alpha }, uHeight: { value: 1 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
    })
}

export type FlameState = { color: string | null; until: number; mgUntil: number }

/** Blue Bunsen flame; outer cone takes a flame-test colour while state.color is set. */
export function BunsenFlame({ on, state }: { on: boolean; state: React.MutableRefObject<FlameState> }) {
    const inner = useMemo(() => makeFlameMat(new THREE.Color(0.25, 0.55, 1.5), 0.9), [])
    const outer = useMemo(() => makeFlameMat(new THREE.Color(0.2, 0.25, 1.1), 0.4), [])
    const light = useRef<THREE.PointLight>(null)
    const group = useRef<THREE.Group>(null)
    const level = useRef(0)
    const blue = useMemo(() => new THREE.Color(0.2, 0.25, 1.1), [])
    const tmp = useMemo(() => new THREE.Color(), [])
    const fx = useFx()
    const wp = useMemo(() => new THREE.Vector3(), [])

    useEffect(() => {
        if (group.current) setFxLayer(group.current)
    }, [])

    useFrame(({ clock }, dt) => {
        const t = clock.elapsedTime
        level.current += ((on ? 1 : 0) - level.current) * Math.min(1, dt * 8)
        const lv = level.current
        inner.uniforms.uTime.value = t
        outer.uniforms.uTime.value = t + 3
        inner.uniforms.uHeight.value = Math.max(0.001, lv)
        outer.uniforms.uHeight.value = Math.max(0.001, lv)
        const s = state.current
        const now = performance.now()
        const testing = s.color && now < s.until
        if (testing) {
            tmp.set(s.color!).multiplyScalar(1.6)
            ;(outer.uniforms.uColor.value as THREE.Color).lerp(tmp, Math.min(1, dt * 10))
            outer.uniforms.uAlpha.value = 0.85
        } else {
            ;(outer.uniforms.uColor.value as THREE.Color).lerp(blue, Math.min(1, dt * 4))
            outer.uniforms.uAlpha.value = 0.4
        }
        if (group.current) group.current.visible = lv > 0.02
        const mg = now < s.mgUntil
        if (light.current) {
            const flick = 0.85 + Math.sin(t * 40) * 0.08 + Math.random() * 0.1
            light.current.intensity = mg ? 7 + Math.random() * 3 : lv * (testing ? 0.9 : 0.4) * flick
            light.current.color.set(mg ? "#ffffff" : testing ? s.color! : "#7aa6ff")
        }
        if (group.current && (mg || (testing && lv > 0.5))) {
            group.current.getWorldPosition(wp)
            wp.y += 0.08
            if (mg) {
                fx.glow.emit(wp, { count: 6, spread: 0.02, vel: [0, 0.3, 0], velJitter: 1.4, color: new THREE.Color(3, 3, 3), size: 0.012, life: 0.5, gravity: 0.8 })
                fx.glow.emit(wp, { count: 1, color: new THREE.Color(4, 4, 4), size: 0.12, life: 0.12 })
                fx.smoke.emit(wp, { count: 1, spread: 0.03, vel: [0, 0.35, 0], velJitter: 0.1, color: new THREE.Color(0.95, 0.95, 0.95), size: 0.05, life: 2.5, alpha: 0.5, grow: 3 })
            } else if (Math.random() < 0.6) {
                tmp.set(s.color!).multiplyScalar(2)
                fx.glow.emit(wp, { count: 1, spread: 0.02, vel: [0, 0.4, 0], velJitter: 0.15, color: tmp.clone(), size: 0.03, life: 0.35 })
            }
        }
    })

    return (
        <group>
            <group ref={group}>
                <mesh material={inner} position={[0, 0, 0]}>
                    <coneGeometry args={[0.011, 0.045, 24, 8, true]} />
                </mesh>
                <mesh material={outer} position={[0, 0.03, 0]}>
                    <coneGeometry args={[0.02, 0.13, 24, 12, true]} />
                </mesh>
            </group>
            <pointLight ref={light} position={[0, 0.06, 0]} distance={3} decay={2} intensity={0} />
        </group>
    )
}
