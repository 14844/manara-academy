"use client"

import { useEffect, useRef } from "react"
import * as THREE from "three"

// Black, white and grey like the platform. The lamp is the only colour in the scene.
const LAMP = 0xffd27a

/** Height of the sea at a point — shared by the water mesh and the boats so they ride the same waves. */
function wave(x: number, z: number, t: number) {
    return Math.sin(x * 0.55 + t * 0.9) * 0.1 + Math.cos(z * 0.7 + t * 0.7) * 0.09 + Math.sin((x + z) * 0.31 + t * 0.5) * 0.07
}

/** A folded paper boat: four hull sides and a two-sided sail. */
function paperBoat(): THREE.BufferGeometry {
    const bow = [-1.25, 0.62, 0], stern = [1.25, 0.62, 0]
    const kb = [-0.5, 0, 0], ks = [0.5, 0, 0]
    const l = [0, 0.36, 0.44], r = [0, 0.36, -0.44]
    const peak = [0, 1.05, 0]
    const tris = [
        bow, kb, l, kb, ks, l, ks, stern, l,
        bow, r, kb, kb, r, ks, ks, r, stern,
        [-0.55, 0.3, 0], l, peak, l, [0.55, 0.3, 0], peak,
        [-0.55, 0.3, 0], peak, r, r, peak, [0.55, 0.3, 0],
    ]
    const g = new THREE.BufferGeometry()
    g.setAttribute("position", new THREE.Float32BufferAttribute(tris.flat(), 3))
    g.computeVertexNormals()
    return g
}

/** [distance from the rock, angle, size, drift speed] */
const BOATS: [number, number, number, number][] = [
    [4.6, 0.55, 0.62, 0.03], [6.2, 1.35, 0.5, 0.024], [5.4, 2.5, 0.56, 0.028],
    [8.2, 0.15, 0.5, 0.018], [8.8, 2.0, 0.46, 0.02], [7.4, 3.3, 0.5, 0.022],
    [10.5, 0.85, 0.44, 0.014], [11, 5.6, 0.44, 0.015], [9, 4.4, 0.46, 0.017],
]

export default function LighthouseScene({ onReady }: { onReady?: () => void }) {
    const host = useRef<HTMLDivElement>(null)

    useEffect(() => {
        const el = host.current
        if (!el) return
        let renderer: THREE.WebGLRenderer
        try {
            renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" })
        } catch {
            return // no WebGL: the drawn lighthouse underneath stays visible
        }
        const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches
        const scene = new THREE.Scene()
        scene.fog = new THREE.Fog(0x1b1b1e, 30, 62)
        const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100)
        el.appendChild(renderer.domElement)
        renderer.domElement.style.display = "block"

        scene.add(new THREE.HemisphereLight(0xffffff, 0x2a2a2d, 1.5))
        const moon = new THREE.DirectionalLight(0xffffff, 2.2)
        moon.position.set(6, 9, 10)
        scene.add(moon)

        // Sea
        const seaGeo = new THREE.PlaneGeometry(90, 60, 72, 48)
        seaGeo.rotateX(-Math.PI / 2)
        const seaPos = seaGeo.attributes.position as THREE.BufferAttribute
        const sea = new THREE.Mesh(seaGeo, new THREE.MeshStandardMaterial({ color: 0x2b2b2f, roughness: 0.5, metalness: 0.15, flatShading: true }))
        sea.position.z = -12
        scene.add(sea)

        // Rock
        const stone = new THREE.MeshStandardMaterial({ color: 0x5c5c61, roughness: 1, flatShading: true })
        for (const [x, y, z, s, h] of [[0, 0, 0, 2, 0.5], [-1.5, -0.1, 0.7, 1.1, 0.6], [1.5, -0.1, 0.5, 1.2, 0.5], [0.4, -0.2, 1.5, 1, 0.5]]) {
            const m = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 1), stone)
            m.position.set(x, y, z)
            m.scale.y = h
            m.rotation.y = x * 2 + z
            scene.add(m)
        }

        // Tower: five bands, white and charcoal
        const white = new THREE.MeshStandardMaterial({ color: 0xf5f5f5, roughness: 0.75 })
        const coal = new THREE.MeshStandardMaterial({ color: 0x36363b, roughness: 0.7 })
        const dark = new THREE.MeshStandardMaterial({ color: 0x1a1a1d, roughness: 0.6, metalness: 0.3 })
        const glow = new THREE.MeshBasicMaterial({ color: LAMP })
        const add = (g: THREE.BufferGeometry, m: THREE.Material, y: number, x = 0, z = 0) => {
            const mesh = new THREE.Mesh(g, m)
            mesh.position.set(x, y, z)
            scene.add(mesh)
            return mesh
        }
        const base = 0.7, bandH = 0.92, at = (k: number) => 1.02 - k * 0.075
        for (let i = 0; i < 5; i++) add(new THREE.CylinderGeometry(at(i + 1), at(i), bandH, 40), i % 2 ? coal : white, base + bandH * (i + 0.5))
        const top = base + bandH * 5
        add(new THREE.BoxGeometry(0.5, 0.85, 0.2), dark, base + 0.42, 0, 0.95)
        for (const k of [1.7, 3.55]) add(new THREE.BoxGeometry(0.2, 0.34, 0.12), glow, base + bandH * k, 0, at(k) - 0.03)
        add(new THREE.CylinderGeometry(0.98, 0.72, 0.2, 40), dark, top + 0.1)
        const rail = add(new THREE.TorusGeometry(0.94, 0.025, 8, 48), dark, top + 0.55)
        rail.rotation.x = Math.PI / 2
        const post = new THREE.CylinderGeometry(0.018, 0.018, 0.4, 6)
        for (let i = 0; i < 14; i++) {
            const a = (i / 14) * Math.PI * 2
            add(post, dark, top + 0.36, Math.cos(a) * 0.94, Math.sin(a) * 0.94)
        }
        const lampY = top + 0.68
        add(new THREE.CylinderGeometry(0.5, 0.5, 0.92, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0xffe9bd, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }), lampY)
        add(new THREE.SphereGeometry(0.27, 20, 14), glow, lampY)
        add(new THREE.ConeGeometry(0.74, 0.72, 40), coal, lampY + 0.8)
        add(new THREE.SphereGeometry(0.09, 12, 8), dark, lampY + 1.2)
        const lampLight = new THREE.PointLight(LAMP, 14, 14, 1.4)
        lampLight.position.set(0, lampY, 1.1)
        scene.add(lampLight)

        // Beam
        const spin = new THREE.Group()
        spin.position.y = lampY
        scene.add(spin)
        const beamGeo = new THREE.CylinderGeometry(0.16, 2.3, 19, 48, 1, true)
        beamGeo.translate(0, -9.5, 0)
        const beamMat = new THREE.ShaderMaterial({
            transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
            uniforms: { color: { value: new THREE.Color(LAMP) } },
            vertexShader: "varying float d; varying vec3 n; varying vec3 v; void main(){ d = uv.y; vec4 p = modelViewMatrix * vec4(position,1.); n = normalize(normalMatrix * normal); v = normalize(-p.xyz); gl_Position = projectionMatrix * p; }",
            fragmentShader: "uniform vec3 color; varying float d; varying vec3 n; varying vec3 v; void main(){ float edge = pow(abs(dot(normalize(n), normalize(v))), 1.8); gl_FragColor = vec4(color, pow(d, 1.7) * edge * .42); }",
        })
        for (const dir of [1, -1]) {
            const beam = new THREE.Mesh(beamGeo, beamMat)
            beam.rotation.z = dir * (Math.PI / 2 - 0.07)
            spin.add(beam)
            const spot = new THREE.SpotLight(LAMP, 70, 34, 0.24, 0.7, 1)
            spot.target.position.set(dir * 10, -5.4, 0)
            spin.add(spot, spot.target)
        }

        // Boats
        const boatGeo = paperBoat()
        const paper = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, side: THREE.DoubleSide, flatShading: true, emissive: 0x4a4a4d, emissiveIntensity: 0.6 })
        const boats = BOATS.map(([r, a, s, sp]) => {
            const mesh = new THREE.Mesh(boatGeo, paper)
            mesh.scale.setScalar(s)
            scene.add(mesh)
            return { mesh, r, a, sp }
        })

        // Stars
        const stars = new Float32Array(260 * 3)
        for (let i = 0; i < 260; i++) stars.set([(Math.random() - 0.5) * 90, 3 + Math.random() * 28, -34], i * 3)
        const starGeo = new THREE.BufferGeometry()
        starGeo.setAttribute("position", new THREE.BufferAttribute(stars, 3))
        scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.11, transparent: true, opacity: 0.75, fog: false })))

        let px = 0, cx = 0
        const frame = (t: number) => {
            for (let i = 0; i < seaPos.count; i++) {
                seaPos.setY(i, wave(seaPos.getX(i), seaPos.getZ(i) - 12, t))
            }
            seaPos.needsUpdate = true
            for (const b of boats) {
                const a = b.a + t * b.sp
                const x = Math.cos(a) * b.r, z = Math.sin(a) * b.r * 0.75
                b.mesh.position.set(x, wave(x, z, t) + 0.02, z)
                b.mesh.rotation.set(Math.sin(t * 1.1 + b.r) * 0.07, Math.sin(b.r * 7 + t * 0.12) * 0.55, Math.cos(t * 0.9 + b.r) * 0.08)
            }
            spin.rotation.y = 0.35 + t * 0.32
            cx += (px - cx) * 0.04
            camera.position.x = cx * 0.9
            camera.lookAt(0, 3.2, 0)
            renderer.render(scene, camera)
        }

        const resize = () => {
            const w = el.clientWidth, h = el.clientHeight
            if (!w || !h) return
            const wide = window.matchMedia("(min-width: 1024px)").matches // same point where the text moves beside it
            renderer.setPixelRatio(Math.min(window.devicePixelRatio, wide ? 2 : 1.5))
            renderer.setSize(w, h)
            camera.aspect = w / h
            camera.position.set(0, 3.2, wide ? 15.5 : 32)
            // Wide: the tower stands on the left, beside the text. Narrow: under the text.
            if (wide) camera.setViewOffset(w, h, w * 0.25, -h * 0.1, w, h)
            else camera.setViewOffset(w, h, 0, -h * 0.32, w, h)
            camera.updateProjectionMatrix()
            if (still) frame(2)
        }
        resize()

        let raf = 0, visible = true, clock = 0, last = 0
        const loop = (now: number) => {
            raf = requestAnimationFrame(loop)
            clock += Math.min(0.05, (now - last) / 1000)
            last = now
            frame(clock)
        }
        const sync = () => {
            cancelAnimationFrame(raf)
            if (still || !visible || document.hidden) return
            last = performance.now()
            raf = requestAnimationFrame(loop)
        }
        frame(still ? 2 : 0)
        sync()
        onReady?.()

        const move = (e: PointerEvent) => { px = (e.clientX / window.innerWidth - 0.5) * 2 }
        const ro = new ResizeObserver(resize)
        ro.observe(el)
        const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; sync() })
        io.observe(el)
        document.addEventListener("visibilitychange", sync)
        window.addEventListener("pointermove", move, { passive: true })

        return () => {
            cancelAnimationFrame(raf)
            ro.disconnect()
            io.disconnect()
            document.removeEventListener("visibilitychange", sync)
            window.removeEventListener("pointermove", move)
            scene.traverse((o) => {
                const m = o as THREE.Mesh
                m.geometry?.dispose()
                if (m.material) (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => x.dispose())
            })
            renderer.dispose()
            renderer.domElement.remove()
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    return <div ref={host} className="absolute inset-0" />
}
