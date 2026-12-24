"use client"

import dynamic from "next/dynamic"
import { useEffect, useRef, useState, type RefObject } from "react"
import { cn } from "@/lib/utils"
import { LighthouseArt } from "./lighthouse-art"
import type { MoleculeId } from "./molecule-scene"

const LighthouseScene = dynamic(() => import("./lighthouse-scene"), { ssr: false })
const MoleculeScene = dynamic(() => import("./molecule-scene"), { ssr: false })

/** 3D starts after the page is readable and idle (and near the screen, when `near` is given). Data-saver visitors keep the drawing. */
function useIdleStart(near?: RefObject<HTMLElement | null>) {
    const [go, setGo] = useState(false)
    useEffect(() => {
        const net = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
        if (net?.saveData) return
        const start = () => setGo(true)
        if (near?.current) {
            const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); start() } }, { rootMargin: "300px" })
            io.observe(near.current)
            return () => io.disconnect()
        }
        if ("requestIdleCallback" in window) {
            const id = window.requestIdleCallback(start, { timeout: 2000 })
            return () => window.cancelIdleCallback(id)
        }
        const t = setTimeout(start, 600)
        return () => clearTimeout(t)
    }, [near])
    return go
}

export function LighthouseStage() {
    const go = useIdleStart()
    const [ready, setReady] = useState(false)
    return (
        <div className="absolute inset-0" aria-hidden="true">
            <LighthouseArt
                className={cn(
                    "absolute inset-x-0 bottom-0 h-[40%] w-full transition-opacity duration-700 lg:left-0 lg:right-auto lg:h-[88%] lg:w-[54%]",
                    ready && "opacity-0",
                )}
            />
            <div className={cn("absolute inset-0 transition-opacity duration-700", ready ? "opacity-100" : "opacity-0")}>
                {go && <LighthouseScene onReady={() => setReady(true)} />}
            </div>
        </div>
    )
}

const MOLECULES: { id: MoleculeId; name: string; formula: React.ReactNode; note: string }[] = [
    { id: "water", name: "الماء", formula: <>H<sub>2</sub>O</>, note: "الزاوية بين الرابطتين 104.5 درجة، والجزيء منحني" },
    { id: "methane", name: "الميثان", formula: <>CH<sub>4</sub></>, note: "هرم رباعي، والزاوية 109.5 درجة" },
    { id: "benzene", name: "البنزين", formula: <>C<sub>6</sub>H<sub>6</sub></>, note: "حلقة سداسية مستوية، والزاوية 120 درجة" },
]

/** Flat drawing shown until the 3D is ready, and kept when 3D is not available. */
const FLAT: Record<MoleculeId, { atoms: [number, number, "C" | "H" | "O"][]; bonds: [number, number][] }> = {
    water: { atoms: [[100, 72, "O"], [42, 118, "H"], [158, 118, "H"]], bonds: [[0, 1], [0, 2]] },
    methane: { atoms: [[100, 96, "C"], [100, 32, "H"], [40, 122, "H"], [160, 122, "H"], [112, 158, "H"]], bonds: [[0, 1], [0, 2], [0, 3], [0, 4]] },
    benzene: {
        atoms: [
            [145, 100, "C"], [123, 139, "C"], [77, 139, "C"], [55, 100, "C"], [77, 61, "C"], [123, 61, "C"],
            [180, 100, "H"], [140, 169, "H"], [60, 169, "H"], [20, 100, "H"], [60, 31, "H"], [140, 31, "H"],
        ],
        bonds: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0], [0, 6], [1, 7], [2, 8], [3, 9], [4, 10], [5, 11]],
    },
}
const ATOM = { C: { r: 17, fill: "#33424a" }, H: { r: 13, fill: "#f6f3e8" }, O: { r: 24, fill: "#e0584a" } }

function MoleculeArt({ id, className }: { id: MoleculeId; className?: string }) {
    const { atoms, bonds } = FLAT[id]
    return (
        <svg viewBox="0 0 200 200" className={className} aria-hidden="true">
            {bonds.map(([a, b]) => (
                <line key={`${a}-${b}`} x1={atoms[a][0]} y1={atoms[a][1]} x2={atoms[b][0]} y2={atoms[b][1]} stroke="#cfd8cf" strokeWidth="7" />
            ))}
            {atoms.map(([x, y, el], i) => <circle key={i} cx={x} cy={y} r={ATOM[el].r} fill={ATOM[el].fill} />)}
        </svg>
    )
}

export function MoleculeStage() {
    const box = useRef<HTMLDivElement>(null)
    const go = useIdleStart(box)
    const [ready, setReady] = useState(false)
    const [id, setId] = useState<MoleculeId>("water")
    const current = MOLECULES.find((m) => m.id === id)!
    return (
        <div ref={box} className="flex h-full flex-col">
            <div className="relative min-h-72 flex-1 sm:min-h-80">
                <MoleculeArt id={id} className={cn("absolute inset-0 m-auto h-60 w-60 transition-opacity duration-500", ready && "opacity-0")} />
                {go && <MoleculeScene id={id} onReady={() => setReady(true)} />}
            </div>
            <p className="min-h-12 text-center text-sm leading-relaxed text-[#cfe5da]" aria-live="polite">
                {current.note}
            </p>
            <div className="mt-3 grid grid-cols-3 gap-2" role="group" aria-label="اختار الجزيء">
                {MOLECULES.map((m) => (
                    <button
                        key={m.id}
                        type="button"
                        aria-pressed={m.id === id}
                        onClick={() => setId(m.id)}
                        className={cn(
                            "min-h-14 rounded-2xl px-2 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f7e7a6]",
                            m.id === id ? "bg-[#f7e7a6] text-[#12352c]" : "bg-white/10 text-white hover:bg-white/15",
                        )}
                    >
                        <span className="block leading-tight">{m.name}</span>
                        <span dir="ltr" className="block text-xs leading-tight opacity-80">{m.formula}</span>
                    </button>
                ))}
            </div>
        </div>
    )
}
