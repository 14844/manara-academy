"use client"

import { Suspense, useEffect, useMemo, useRef, useState } from "react"
import { Canvas } from "@react-three/fiber"
import { useProgress } from "@react-three/drei"
import * as THREE from "three"
import {
    Search, Pause, Play, Globe2, Orbit, Layers, Telescope, X, ZoomIn, ZoomOut, RotateCcw, Languages, Info,
} from "lucide-react"
import {
    BODIES, BODY, daysNow, dateFromDays, formatDay, formatYear, searchBodies, skyDirection, OBSERVER, type BodyId,
} from "./bodies"
import { SystemScene, InsideScene, SkyScene, type SimClock, type SkyControl } from "./scenes"

type Mode = "system" | "inside" | "sky"

const SPEEDS = [
    { v: 1 / 86400, ar: "الوقت الحقيقي", en: "Real time" },
    { v: 1 / 144, ar: "10 دقايق/ث", en: "10 min/s" },
    { v: 1 / 24, ar: "ساعة/ث", en: "1 h/s" },
    { v: 1, ar: "يوم/ث", en: "1 day/s" },
    { v: 10, ar: "10 أيام/ث", en: "10 days/s" },
    { v: 100, ar: "100 يوم/ث", en: "100 days/s" },
]
const SYSTEM_SPEEDS = [2, 3, 4, 5]
const SKY_SPEEDS = [0, 1, 2, 3]

function hasWebGL() {
    try {
        const c = document.createElement("canvas")
        return !!(c.getContext("webgl2") || c.getContext("webgl"))
    } catch {
        return false
    }
}

function Loader({ isAr }: { isAr: boolean }) {
    const { active, progress } = useProgress()
    if (!active) return null
    return (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-[#050b1f]/85 text-white">
            <Orbit className="h-10 w-10 animate-spin text-sky-300" style={{ animationDuration: "3s" }} />
            <p className="text-sm font-bold">{isAr ? "بنجهّز الكواكب..." : "Loading the planets..."} {Math.round(progress)}%</p>
            <div className="h-1.5 w-48 overflow-hidden rounded-full bg-white/20">
                <div className="h-full bg-sky-400 transition-all" style={{ width: `${progress}%` }} />
            </div>
        </div>
    )
}

export function SolarSystemLab() {
    const [lang, setLang] = useState<"ar" | "en">("ar")
    const isAr = lang === "ar"
    const t = (ar: string, en: string) => (isAr ? ar : en)

    const [webgl, setWebgl] = useState(true)
    useEffect(() => setWebgl(hasWebGL()), [])

    const [mode, setMode] = useState<Mode>("system")
    const [selected, setSelected] = useState<BodyId | null>(null)
    const [speedIdx, setSpeedIdx] = useState(4)
    const [paused, setPaused] = useState(false)
    const [query, setQuery] = useState("")
    const [showResults, setShowResults] = useState(false)
    const [toast, setToast] = useState<string | null>(null)
    const [weight, setWeight] = useState(60)
    const [panelOpen, setPanelOpen] = useState(true)

    const days = useRef(daysNow())
    const speed = useRef(SPEEDS[4].v)
    const clock: SimClock = useMemo(() => ({ days, speed }), [])
    const fov = useRef(70)
    const lookAt = useRef<BodyId | null>(null)
    const skyCtl: SkyControl = useMemo(() => ({ fov, lookAt }), [])

    useEffect(() => {
        speed.current = paused ? 0 : SPEEDS[speedIdx].v
    }, [paused, speedIdx])

    // displayed date
    const [shownDays, setShownDays] = useState(days.current)
    useEffect(() => {
        const id = setInterval(() => setShownDays(days.current), 250)
        return () => clearInterval(id)
    }, [])

    useEffect(() => {
        if (!toast) return
        const id = setTimeout(() => setToast(null), 3500)
        return () => clearTimeout(id)
    }, [toast])

    const results = useMemo(() => searchBodies(query), [query])
    const body = selected ? BODY[selected] : null

    const select = (id: BodyId) => {
        setQuery("")
        setShowResults(false)
        setPanelOpen(true)
        if (mode === "sky") {
            setSelected(id)
            const [, y] = skyDirection(id, days.current)
            if (y < 0) setToast(t(`${BODY[id].ar} تحت الأفق دلوقتي — سرّع الوقت واستنى لما يطلع 🌅`, `${BODY[id].en} is below the horizon now — speed up time and wait for it to rise 🌅`))
            lookAt.current = id
            return
        }
        if (mode === "inside") setMode("system")
        setSelected(id)
        // slow time so you can watch it spin
        setSpeedIdx(2)
        setPaused(false)
    }

    const goSystem = () => {
        setMode("system")
        setSelected(null)
        setSpeedIdx(4)
        setPaused(false)
    }

    const goSky = (focus?: BodyId) => {
        setMode("sky")
        setSpeedIdx(1)
        setPaused(false)
        fov.current = 70
        // the sky view always opens on the real "now" (tonight's sky)
        days.current = daysNow()
        setShownDays(days.current)
        if (focus) {
            setSelected(focus)
            lookAt.current = focus
            const [, y] = skyDirection(focus, days.current)
            if (y < 0) setToast(t(`${BODY[focus].ar} تحت الأفق دلوقتي — سرّع الوقت واستنى لما يطلع 🌅`, `${BODY[focus].en} is below the horizon now — speed up time and wait for it to rise 🌅`))
        }
    }

    const resetNow = () => { days.current = daysNow(); setShownDays(days.current) }

    const date = dateFromDays(shownDays)
    const dateText = date.toLocaleString(isAr ? "ar-EG" : "en-GB", {
        timeZone: "Africa/Cairo",
        year: "numeric", month: "long", day: "numeric",
        ...(mode === "sky" ? { hour: "2-digit", minute: "2-digit" } : {}),
    })

    const speedList = mode === "sky" ? SKY_SPEEDS : SYSTEM_SPEEDS

    if (!webgl) {
        return (
            <div className="flex h-full items-center justify-center p-6 text-center text-white" dir={isAr ? "rtl" : "ltr"}>
                <p className="max-w-sm text-sm font-bold">{t("جهازك أو المتصفح مش بيدعم الرسومات ثلاثية الأبعاد (WebGL). جرّب Chrome أو فعّل تسريع الرسومات من الإعدادات.", "Your device/browser does not support 3D graphics (WebGL). Try Chrome or enable hardware acceleration.")}</p>
            </div>
        )
    }

    const chip = (id: BodyId) => {
        const b = BODY[id]
        const active = selected === id
        return (
            <button
                key={id}
                onClick={() => select(id)}
                className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold shadow transition ${active ? "bg-sky-500 text-white" : "bg-white/90 text-slate-800 hover:bg-white"}`}
            >
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: b.color }} />
                {isAr ? b.ar : b.en}
            </button>
        )
    }

    return (
        <div className="relative h-full w-full overflow-hidden rounded-[1.75rem] bg-[#050b1f] select-none" dir={isAr ? "rtl" : "ltr"}>
            <Canvas
                key={mode === "inside" ? `inside-${selected}` : mode}
                dpr={[1, 1.75]}
                gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.25 }}
                camera={
                    mode === "sky"
                        ? { position: [0, 0, 0], fov: 70, near: 0.1, far: 2000 }
                        : mode === "inside"
                            // look straight into the cut-away quarter (x<0, z<0)
                            ? { position: [-7.5, 4.2, -7.5], fov: 45, near: 0.05, far: 1000 }
                            : { position: [0, 55, 100], fov: 50, near: 0.05, far: 3000 }
                }
                style={{ touchAction: "none" }}
            >
                <Suspense fallback={null}>
                    {mode === "system" && <SystemScene clock={clock} selected={selected} onSelect={select} isAr={isAr} />}
                    {mode === "inside" && selected && <InsideScene bodyId={selected} isAr={isAr} />}
                    {mode === "sky" && <SkyScene clock={clock} ctl={skyCtl} isAr={isAr} onPick={select} />}
                </Suspense>
            </Canvas>
            <Loader isAr={isAr} />

            {/* ---------- top bar ---------- */}
            <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-wrap items-start gap-2 p-3">
                <div className="pointer-events-auto relative w-full max-w-[15rem]">
                    <Search className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 start-3" />
                    <input
                        value={query}
                        onChange={(e) => { setQuery(e.target.value); setShowResults(true) }}
                        onFocus={() => setShowResults(true)}
                        onKeyDown={(e) => { if (e.key === "Enter" && results[0]) select(results[0].id) }}
                        placeholder={t("دوّر على كوكب... (مثلاً زحل)", "Search a planet... (e.g. Saturn)")}
                        className="h-10 w-full rounded-xl border-0 bg-white/95 text-sm font-semibold text-slate-900 shadow-lg outline-none ring-sky-400 placeholder:text-slate-400 focus:ring-2 ps-9 pe-3"
                    />
                    {showResults && query && (
                        <div className="absolute inset-x-0 top-11 overflow-hidden rounded-xl bg-white shadow-xl">
                            {results.length === 0 ? (
                                <p className="px-3 py-2 text-xs text-slate-500">{t("مفيش نتايج", "No results")}</p>
                            ) : results.map((b) => (
                                <button key={b.id} onClick={() => select(b.id)} className="flex w-full items-center gap-2 px-3 py-2 text-start text-sm font-bold text-slate-800 hover:bg-sky-50">
                                    <span className="h-3 w-3 rounded-full" style={{ background: b.color }} />
                                    {isAr ? b.ar : b.en}
                                    <span className="ms-auto text-xs font-medium text-slate-400">{isAr ? b.en : b.ar}</span>
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                <div className="pointer-events-auto flex overflow-hidden rounded-xl bg-white/95 p-1 shadow-lg">
                    <button onClick={goSystem} className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${mode !== "sky" ? "bg-sky-500 text-white" : "text-slate-700 hover:bg-slate-100"}`}>
                        <Orbit className="h-4 w-4" />{t("المجموعة الشمسية", "Solar system")}
                    </button>
                    <button onClick={() => goSky()} className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${mode === "sky" ? "bg-sky-500 text-white" : "text-slate-700 hover:bg-slate-100"}`}>
                        <Telescope className="h-4 w-4" />{t("السما من الأرض", "Sky from Earth")}
                    </button>
                </div>

                <button onClick={() => setLang(isAr ? "en" : "ar")} className="pointer-events-auto flex h-10 items-center gap-1 rounded-xl bg-white/95 px-3 text-xs font-bold text-slate-800 shadow-lg hover:bg-white">
                    <Languages className="h-4 w-4" />{isAr ? "EN" : "عربي"}
                </button>
            </div>

            {/* ---------- sky helpers ---------- */}
            {mode === "sky" && (
                <div className="pointer-events-none absolute top-16 z-20 flex flex-col gap-2 p-3 start-0">
                    <div className="pointer-events-auto rounded-xl bg-white/95 px-3 py-2 text-xs font-semibold text-slate-700 shadow-lg max-w-[15rem]">
                        {t(`📍 إنت واقف في ${OBSERVER.nameAr}. اسحب بالماوس أو صباعك علشان تبص حواليك، والكواكب في أماكنها الحقيقية.`, `📍 You are standing in ${OBSERVER.nameEn}. Drag to look around — planets are in their real positions.`)}
                    </div>
                    <div className="pointer-events-auto flex gap-1.5">
                        <button title={t("تكبير", "Zoom in")} onClick={() => { fov.current = Math.max(6, fov.current * 0.6) }} className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/95 text-slate-800 shadow-lg hover:bg-white"><ZoomIn className="h-4 w-4" /></button>
                        <button title={t("تصغير", "Zoom out")} onClick={() => { fov.current = Math.min(85, fov.current / 0.6) }} className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/95 text-slate-800 shadow-lg hover:bg-white"><ZoomOut className="h-4 w-4" /></button>
                    </div>
                </div>
            )}

            {/* ---------- info panel ---------- */}
            {body && mode !== "inside" && panelOpen && (
                <div className="absolute inset-x-2 bottom-28 z-20 max-h-[46%] overflow-y-auto rounded-2xl bg-white/95 p-4 text-slate-900 shadow-2xl md:inset-x-auto md:bottom-auto md:top-16 md:max-h-[calc(100%-11rem)] md:w-80 end-2 md:end-3">
                    <div className="mb-2 flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                            <span className="h-4 w-4 rounded-full ring-2 ring-white shadow" style={{ background: body.color }} />
                            <h3 className="text-xl font-black">{isAr ? body.ar : body.en}</h3>
                            <span className="text-xs font-semibold text-slate-400">{isAr ? body.en : body.ar}</span>
                        </div>
                        <button onClick={() => setPanelOpen(false)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X className="h-4 w-4" /></button>
                    </div>
                    <p className="mb-3 text-sm leading-relaxed text-slate-600">{isAr ? body.blurbAr : body.blurbEn}</p>

                    <div className="mb-3 grid grid-cols-2 gap-2 text-xs">
                        {[
                            [t("القطر", "Diameter"), `${body.facts.diameterKm.toLocaleString(isAr ? "ar-EG" : "en")} ${t("كم", "km")}`],
                            [t("الكتلة", "Mass"), `${body.facts.massEarth.toLocaleString(isAr ? "ar-EG" : "en")} × ${t("الأرض", "Earth")}`],
                            [t("الجاذبية", "Gravity"), `${body.facts.gravity} m/s²`],
                            [t("الحرارة", "Temperature"), `${body.facts.tempC} °C`],
                            [t("طول اليوم", "Day length"), formatDay(body.rotHours, isAr) + (body.rotHours < 0 ? t(" (عكسي)", " (retrograde)") : "")],
                            body.id === "sun"
                                ? [t("دورة حول المجرة", "Orbit of galaxy"), t("230 مليون سنة", "230 million years")]
                                : body.id === "moon"
                                    ? [t("دورة حول الأرض", "Orbit of Earth"), formatYear(body.periodDays, isAr)]
                                    : [t("طول السنة", "Year length"), formatYear(body.periodDays, isAr)],
                            [t("الأقمار", "Moons"), String(body.facts.moons)],
                            [t("ميل المحور", "Axial tilt"), `${body.tiltDeg}°`],
                        ].map(([k, v]) => (
                            <div key={k} className="rounded-xl bg-slate-100 px-2.5 py-2">
                                <div className="text-[10px] font-bold text-slate-500">{k}</div>
                                <div className="font-black text-slate-900">{v}</div>
                            </div>
                        ))}
                    </div>

                    {body.id !== "sun" && (
                        <div className="mb-3 rounded-xl bg-sky-50 p-2.5 text-xs">
                            <label className="flex items-center gap-2 font-bold text-slate-700">
                                {t("وزنك على الأرض", "Your weight on Earth")}
                                <input type="number" min={1} max={300} value={weight} onChange={(e) => setWeight(Math.max(1, Math.min(300, Number(e.target.value) || 0)))} className="w-16 rounded-lg border border-slate-200 bg-white px-2 py-1 text-center font-black" />
                                {t("كجم", "kg")}
                            </label>
                            <p className="mt-1.5 font-semibold text-slate-700">
                                {t(`هتحس إن وزنك هنا ${(weight * body.facts.gravity / 9.81).toFixed(1)} كجم (${(weight * body.facts.gravity).toFixed(0)} نيوتن)`, `You would feel like ${(weight * body.facts.gravity / 9.81).toFixed(1)} kg here (${(weight * body.facts.gravity).toFixed(0)} N)`)}
                            </p>
                        </div>
                    )}

                    <div className="grid grid-cols-2 gap-2">
                        <button onClick={() => { setMode("inside"); setPanelOpen(true) }} className="flex items-center justify-center gap-1.5 rounded-xl bg-sky-500 px-3 py-2 text-xs font-bold text-white hover:bg-sky-600">
                            <Layers className="h-4 w-4" />{t("شوفه من جوه", "See inside")}
                        </button>
                        {mode === "sky" ? (
                            <button onClick={goSystem} className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-800 px-3 py-2 text-xs font-bold text-white hover:bg-slate-900">
                                <Orbit className="h-4 w-4" />{t("روح له في الفضاء", "Fly to it")}
                            </button>
                        ) : body.id !== "earth" ? (
                            <button onClick={() => goSky(body.id)} className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-800 px-3 py-2 text-xs font-bold text-white hover:bg-slate-900">
                                <Telescope className="h-4 w-4" />{t("شوفه من الأرض", "See from Earth")}
                            </button>
                        ) : (
                            <button onClick={goSystem} className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-800 px-3 py-2 text-xs font-bold text-white hover:bg-slate-900">
                                <Globe2 className="h-4 w-4" />{t("المجموعة كلها", "Whole system")}
                            </button>
                        )}
                    </div>
                    {mode === "system" && (
                        <p className="mt-2 text-[11px] text-slate-500">{t("💡 لفّ حوالين الكوكب وقرّب بالماوس أو بصباعين. الخط الأبيض هو محور دورانه.", "💡 Orbit and zoom with the mouse or two fingers. The white line is its spin axis.")}</p>
                    )}
                </div>
            )}
            {body && mode !== "inside" && !panelOpen && (
                <button onClick={() => setPanelOpen(true)} className="absolute top-16 z-20 flex items-center gap-1.5 rounded-xl bg-white/95 px-3 py-2 text-xs font-bold text-slate-800 shadow-lg end-3">
                    <Info className="h-4 w-4" />{isAr ? body.ar : body.en}
                </button>
            )}

            {/* ---------- inside legend ---------- */}
            {mode === "inside" && body && (
                <div className="absolute inset-x-2 bottom-3 z-20 max-h-[50%] overflow-y-auto rounded-2xl bg-white/95 p-4 text-slate-900 shadow-2xl md:inset-x-auto md:bottom-auto md:top-16 md:w-80 end-2 md:end-3">
                    <div className="mb-2 flex items-center justify-between">
                        <h3 className="text-lg font-black">{t(`${body.ar} من جوه`, `Inside ${body.en}`)}</h3>
                        <button onClick={() => setMode("system")} className="flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-200">
                            <RotateCcw className="h-3.5 w-3.5" />{t("رجوع", "Back")}
                        </button>
                    </div>
                    <ol className="space-y-2">
                        {body.layers.map((l) => (
                            <li key={l.en} className="flex gap-2.5 rounded-xl bg-slate-50 p-2">
                                <span className="mt-0.5 h-4 w-4 shrink-0 rounded-full ring-2 ring-white shadow" style={{ background: l.color }} />
                                <div>
                                    <div className="text-sm font-black">{isAr ? l.ar : l.en}</div>
                                    <div className="text-xs text-slate-600">{isAr ? l.descAr : l.descEn}</div>
                                </div>
                            </li>
                        ))}
                    </ol>
                    <p className="mt-2 text-[11px] text-slate-500">{t("💡 لفّ القطاع بالماوس علشان تشوف الطبقات من كل الزوايا.", "💡 Rotate the cutaway to see the layers from every angle.")}</p>
                </div>
            )}

            {/* ---------- bottom: chips + time ---------- */}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-col gap-2 p-3">
                {mode !== "inside" && (
                    <div className="pointer-events-auto flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                        {BODIES.filter((b) => mode !== "sky" || b.id !== "earth").map((b) => chip(b.id))}
                    </div>
                )}
                {mode !== "inside" && (
                    <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 self-start rounded-xl bg-white/95 p-1.5 shadow-lg">
                        <button onClick={() => setPaused((p) => !p)} className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-500 text-white hover:bg-sky-600" title={paused ? t("تشغيل", "Play") : t("إيقاف", "Pause")}>
                            {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                        </button>
                        {speedList.map((i) => (
                            <button key={i} onClick={() => { setSpeedIdx(i); setPaused(false) }} className={`rounded-lg px-2 py-1.5 text-[11px] font-bold transition ${speedIdx === i && !paused ? "bg-slate-800 text-white" : "text-slate-700 hover:bg-slate-100"}`}>
                                {isAr ? SPEEDS[i].ar : SPEEDS[i].en}
                            </button>
                        ))}
                        <span className="px-1.5 text-[11px] font-black text-slate-800">{dateText}</span>
                        <button onClick={resetNow} className="rounded-lg px-2 py-1.5 text-[11px] font-bold text-sky-600 hover:bg-sky-50">{t("النهارده", "Today")}</button>
                    </div>
                )}
                {mode === "system" && !selected && (
                    <p className="pointer-events-none self-start rounded-lg bg-black/40 px-2 py-1 text-[10px] text-white/80">
                        {t("الأحجام والمسافات مكبّرة علشان الكواكب تبان. مواقع الكواكب على مداراتها حسب التاريخ الحقيقي.", "Sizes and distances are not to scale so everything is visible. Positions follow the real date.")}
                    </p>
                )}
            </div>

            {toast && (
                <div className="absolute left-1/2 top-16 z-30 -translate-x-1/2 rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-slate-900 shadow-xl">{toast}</div>
            )}
        </div>
    )
}
