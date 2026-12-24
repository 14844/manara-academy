"use client"

import { useEffect, useRef } from "react"
import * as THREE from "three"

export type MoleculeId = "water" | "methane" | "benzene"
type Atom = ["C" | "H" | "O", number, number, number]
type Bond = [number, number, 1 | 2]

const ring = (r: number, el: "C" | "H"): Atom[] =>
    Array.from({ length: 6 }, (_, i) => [el, Math.cos((i * Math.PI) / 3) * r, Math.sin((i * Math.PI) / 3) * r, 0])
const T = 1.09 / Math.sqrt(3)
const HALF = ((104.5 / 2) * Math.PI) / 180

/** Real shapes: bond lengths in ångström, bond angles as measured. */
const MOLECULES: Record<MoleculeId, { atoms: Atom[]; bonds: Bond[]; scale: number }> = {
    water: {
        atoms: [["O", 0, 0.25, 0], ["H", Math.sin(HALF) * 0.96, 0.25 - Math.cos(HALF) * 0.96, 0], ["H", -Math.sin(HALF) * 0.96, 0.25 - Math.cos(HALF) * 0.96, 0]],
        bonds: [[0, 1, 1], [0, 2, 1]],
        scale: 1.75,
    },
    methane: {
        atoms: [["C", 0, 0, 0], ["H", T, T, T], ["H", -T, -T, T], ["H", -T, T, -T], ["H", T, -T, -T]],
        bonds: [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1]],
        scale: 1.45,
    },
    benzene: {
        atoms: [...ring(1.39, "C"), ...ring(2.48, "H")],
        bonds: Array.from({ length: 6 }).flatMap((_, i): Bond[] => [[i, (i + 1) % 6, i % 2 ? 1 : 2], [i, i + 6, 1]]),
        scale: 0.8,
    },
}
const LOOK = { C: { color: 0x33424a, r: 0.36 }, H: { color: 0xf6f3e8, r: 0.25 }, O: { color: 0xe0584a, r: 0.4 } }

export default function MoleculeScene({ id, onReady }: { id: MoleculeId; onReady?: () => void }) {
    const host = useRef<HTMLDivElement>(null)
    const show = useRef<((id: MoleculeId) => void) | null>(null)

    useEffect(() => {
        const el = host.current
        if (!el) return
        let renderer: THREE.WebGLRenderer
        try {
            renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" })
        } catch {
            return
        }
        const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches
        const scene = new THREE.Scene()
        const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 50)
        camera.position.z = 8
        el.appendChild(renderer.domElement)
        renderer.domElement.style.display = "block"
        scene.add(new THREE.HemisphereLight(0xffffff, 0x1d5a4e, 1.7))
        const key = new THREE.DirectionalLight(0xffffff, 2.6)
        key.position.set(4, 6, 7)
        scene.add(key)

        const group = new THREE.Group()
        scene.add(group)
        const sphere = new THREE.SphereGeometry(1, 40, 28)
        const stick = new THREE.CylinderGeometry(0.075, 0.075, 1, 16)
        const mats = Object.fromEntries(Object.entries(LOOK).map(([k, v]) => [k, new THREE.MeshStandardMaterial({ color: v.color, roughness: 0.35, metalness: 0.05 })]))
        const stickMat = new THREE.MeshStandardMaterial({ color: 0xcfd8cf, roughness: 0.5 })

        let pop = 1
        const build = (mid: MoleculeId) => {
            group.clear()
            const m = MOLECULES[mid]
            const at = m.atoms.map(([, x, y, z]) => new THREE.Vector3(x, y, z))
            m.atoms.forEach(([kind], i) => {
                const s = new THREE.Mesh(sphere, mats[kind])
                s.position.copy(at[i])
                s.scale.setScalar(LOOK[kind].r)
                group.add(s)
            })
            for (const [a, b, order] of m.bonds) {
                const dir = at[b].clone().sub(at[a])
                const side = order === 2 ? new THREE.Vector3(-dir.y, dir.x, 0).normalize().multiplyScalar(0.11) : new THREE.Vector3()
                for (const k of order === 2 ? [1, -1] : [0]) {
                    const c = new THREE.Mesh(stick, stickMat)
                    c.position.copy(at[a]).add(at[b]).multiplyScalar(0.5).addScaledVector(side, k)
                    c.scale.y = dir.length()
                    c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize())
                    group.add(c)
                }
            }
            group.userData.size = m.scale
            pop = still ? 1 : 0.6
            group.rotation.set(0.25, 0.4, 0)
            if (still) draw()
        }
        const draw = () => {
            pop += (1 - pop) * 0.12
            group.scale.setScalar(group.userData.size * pop)
            renderer.render(scene, camera)
        }
        show.current = build
        build(id)

        const resize = () => {
            const w = el.clientWidth, h = el.clientHeight
            if (!w || !h) return
            renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
            renderer.setSize(w, h)
            camera.aspect = w / h
            camera.updateProjectionMatrix()
            draw()
        }
        resize()

        let drag: { x: number; y: number } | null = null
        const down = (e: PointerEvent) => { drag = { x: e.clientX, y: e.clientY }; el.setPointerCapture(e.pointerId) }
        const move = (e: PointerEvent) => {
            if (!drag) return
            group.rotation.y += (e.clientX - drag.x) * 0.01
            group.rotation.x += (e.clientY - drag.y) * 0.01
            drag = { x: e.clientX, y: e.clientY }
            if (still) draw()
        }
        const up = () => { drag = null }
        el.addEventListener("pointerdown", down)
        el.addEventListener("pointermove", move)
        el.addEventListener("pointerup", up)
        el.addEventListener("pointercancel", up)

        let raf = 0, visible = true
        const loop = () => {
            raf = requestAnimationFrame(loop)
            if (!drag) group.rotation.y += 0.006
            draw()
        }
        const sync = () => {
            cancelAnimationFrame(raf)
            if (!still && visible && !document.hidden) raf = requestAnimationFrame(loop)
        }
        sync()
        onReady?.()
        const ro = new ResizeObserver(resize)
        ro.observe(el)
        const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; sync() })
        io.observe(el)
        document.addEventListener("visibilitychange", sync)

        return () => {
            show.current = null
            cancelAnimationFrame(raf)
            ro.disconnect()
            io.disconnect()
            document.removeEventListener("visibilitychange", sync)
            el.removeEventListener("pointerdown", down)
            el.removeEventListener("pointermove", move)
            el.removeEventListener("pointerup", up)
            el.removeEventListener("pointercancel", up)
            sphere.dispose()
            stick.dispose()
            stickMat.dispose()
            Object.values(mats).forEach((m) => m.dispose())
            renderer.dispose()
            renderer.domElement.remove()
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    useEffect(() => { show.current?.(id) }, [id])

    // pan-y: a finger moving up or down still scrolls the page
    return <div ref={host} className="absolute inset-0 cursor-grab touch-pan-y active:cursor-grabbing" />
}
