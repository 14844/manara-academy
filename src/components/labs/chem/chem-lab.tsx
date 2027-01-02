"use client"

import { Canvas } from "@react-three/fiber"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { CAPACITY, EXPERIMENTS, HAZARD_AR, LabSim, REAGENT, SPECIES, reactionById, type SimEvent, type Snap } from "./chemistry"
import { chemAudio } from "./audio"
import { LabScene, type BeakerAt, type Held, type InputState, type SplintState } from "./scene"
import type { FlameState } from "./effects"

type MsgKind = "info" | "warn" | "danger" | "success"
type Msg = { id: number; kind: MsgKind; text: string; eq?: string }

const KIND_STYLE: Record<MsgKind, string> = {
    info: "bg-sky-50 border-sky-300 text-sky-950",
    warn: "bg-amber-50 border-amber-400 text-amber-950",
    danger: "bg-red-50 border-red-500 text-red-950",
    success: "bg-emerald-50 border-emerald-400 text-emerald-950",
}
const KIND_ICON: Record<MsgKind, string> = { info: "💬", warn: "⚠️", danger: "🚨", success: "✅" }

const fmt = (n: number, d = 1) => n.toLocaleString("ar-EG", { maximumFractionDigits: d, minimumFractionDigits: 0 })

function webglOK() {
    try {
        const c = document.createElement("canvas")
        return !!(c.getContext("webgl2") || c.getContext("webgl"))
    } catch {
        return false
    }
}

export function ChemLab() {
    const sim = useMemo(() => new LabSim(), [])
    const [ok, setOk] = useState<boolean | null>(null)
    const [held, setHeld] = useState<Held>(null)
    const [beakerAt, setBeakerAt] = useState<BeakerAt>("mat")
    const [burnerOn, setBurnerOn] = useState(false)
    const [goggles, setGoggles] = useState(false)
    const [splint, setSplint] = useState<SplintState>("unlit")
    const [hover, setHover] = useState<string | null>(null)
    const [dialog, setDialog] = useState<{ id: string; amount: number } | null>(null)
    const [intro, setIntro] = useState(true)
    const [expId, setExpId] = useState("free")
    const [msgs, setMsgs] = useState<Msg[]>([])
    const [muted, setMuted] = useState(false)
    const [quality, setQuality] = useState<"high" | "low">("high")
    const [guideOpen, setGuideOpen] = useState(true)
    const [readoutOpen, setReadoutOpen] = useState(true)
    const [isTouch, setIsTouch] = useState(false)
    const [, setTick] = useState(0)
    const [doneSteps, setDoneSteps] = useState<number[]>([])

    const flags = useRef(new Set<string>())
    const flame = useRef<FlameState>({ color: null, until: 0, mgUntil: 0 })
    const input = useRef<InputState>({ move: { x: 0, y: 0 }, locked: false, shake: 0, aimId: null, touch: false })
    const msgId = useRef(0)
    const refreshAcc = useRef(0)
    const splintTimer = useRef(0)
    const heldTimer = useRef(0)
    const doneRef = useRef(new Set<number>())
    const state = useRef({ held, beakerAt, burnerOn, goggles, splint, expId })
    state.current = { held, beakerAt, burnerOn, goggles, splint, expId }

    useEffect(() => {
        setOk(webglOK())
        setIsTouch(window.matchMedia("(pointer: coarse)").matches)
        return () => chemAudio.stopAll()
    }, [])

    useEffect(() => {
        chemAudio.setMuted(muted)
    }, [muted])

    useEffect(() => {
        chemAudio.setBurner(burnerOn)
    }, [burnerOn])

    const say = useCallback((kind: MsgKind, text: string, eq?: string) => {
        const id = ++msgId.current
        setMsgs((m) => [{ id, kind, text, eq }, ...m].slice(0, 5))
    }, [])

    const exp = EXPERIMENTS.find((e) => e.id === expId) ?? EXPERIMENTS[0]

    const startExperiment = (id: string) => {
        setExpId(id)
        doneRef.current = new Set()
        setDoneSteps([])
        const e = EXPERIMENTS.find((x) => x.id === id)!
        say("info", `${e.icon} ${e.ar}: ${e.intro}`)
    }

    // ---------------- events from the simulation ----------------
    const handleEvents = useCallback(
        (ev: SimEvent[]) => {
            for (const e of ev) {
                if (e.type === "pop") chemAudio.pop(0.5 + Math.random() * 0.6)
                else if (e.type === "explosion") {
                    chemAudio.boom()
                    input.current.shake = 1.3
                    say(
                        "danger",
                        `💥 انفجار! كمية ${e.metal === "k" ? "البوتاسيوم" : "الصوديوم"} كانت كبيرة جداً، والهيدروجين اتجمّع وفرقع مرة واحدة. في المعمل الحقيقي ده ممكن يكسر البيكر ويرش قاعدة كاوية.` +
                            (state.current.goggles ? " كويس إنك لابس النضارة." : " وانت مش لابس نضارة! عينك كانت هتتأذي."),
                    )
                } else if (e.type === "reaction") {
                    const r = reactionById(e.id)
                    if (!r) continue
                    const violent = r.id === "na_water" || r.id === "k_water" || r.id === "na_acid"
                    say(violent ? "warn" : "success", `${r.ar}: ${r.explain}`, r.eq)
                    if (r.id === "pbi2_rain") chemAudio.clink()
                } else if (e.type === "boil") say("info", "المية وصلت 100°C وبدأت تغلي. البخار اللي طالع ده مية في الحالة الغازية.")
                else if (e.type === "overflow") say("warn", "البيكر فاض! السعة 500 مل بس. الزيادة اندلقت على الترابيزة.")
                else if (e.type === "dry") say("warn", "المية كلها اتبخرت والبيكر بيتسخن ناشف. خلي بالك، الحرارة بتعلى بسرعة.")
                else if (e.type === "pink") {
                    flags.current.add("pink")
                    say("success", "اللون بقى وردي: الفينولفثالين بيقول إن المحلول قاعدي (pH أكبر من 8.2).")
                } else if (e.type === "neutral") {
                    flags.current.add("neutral")
                    say("success", "الوردي اختفى! كده القاعدة اتعادلت بالحمض. لو زودت حمض أكتر المحلول هيبقى حمضي.")
                }
            }
        },
        [say],
    )

    // ---------------- per-frame tick ----------------
    const onTick = useCallback(
        (dt: number) => {
            const s = state.current
            const heating = s.beakerAt === "burner" && s.burnerOn
            const ev = sim.step(dt, heating)
            if (ev.length) handleEvents(ev)
            chemAudio.setFizz(sim.fx.bubbles + sim.fx.flame * 0.6)

            if (s.held?.kind === "splint" && s.splint === "lit") {
                splintTimer.current += dt
                if (splintTimer.current > 30) {
                    setSplint("ember")
                    say("info", "العود طفى وبقى متوهج بس (جمرة). ممكن تستخدمه لاختبار الأكسجين، أو ولّعه تاني.")
                }
            }
            if (s.held?.kind === "reagent" && (s.held.id === "na" || s.held.id === "k")) {
                heldTimer.current += dt
                if (heldTimer.current > 25 && heldTimer.current - dt <= 25) say("warn", "الفلز ده بيتأكسد من رطوبة الهوا لو فضل بره الزيت كتير. استخدمه أو رجّعه مكانه (Q).")
            } else heldTimer.current = 0

            refreshAcc.current += dt
            if (refreshAcc.current > 0.25) {
                refreshAcc.current = 0
                setTick((t) => t + 1)
                const e = EXPERIMENTS.find((x) => x.id === s.expId)
                if (e && e.steps.length) {
                    const snap: Snap = { goggles: s.goggles, held: s.held?.kind === "reagent" ? s.held.id : s.held?.kind ?? null, beakerAt: s.beakerAt, burnerOn: s.burnerOn, sim, flags: flags.current }
                    let changed = false
                    e.steps.forEach((st, i) => {
                        if (!doneRef.current.has(i) && st.done(snap)) {
                            doneRef.current.add(i)
                            changed = true
                        }
                    })
                    if (changed) {
                        const arr = [...doneRef.current].sort((a, b) => a - b)
                        setDoneSteps(arr)
                        chemAudio.clink()
                        if (arr.length === e.steps.length) say("success", `🎉 خلّصت تجربة "${e.ar}" بنجاح! جرّب تجربة تانية من القائمة.`)
                    }
                }
            }
        },
        [sim, handleEvents, say],
    )

    // ---------------- interactions ----------------
    const pickReagent = (id: string) => {
        const r = REAGENT[id]
        chemAudio.clink()
        setHeld({ kind: "reagent", id })
        say(r.hazards.some((h) => h === "water" || h === "corrosive" || h === "toxic") ? "warn" : "info", `${r.ar}: ${r.tip}`)
        if (!state.current.goggles && r.hazards.length) say("warn", "قبل ما تستخدمها: البس نضارة الأمان اللي على الترابيزة.")
    }

    const onInteract = useCallback(
        (id: string) => {
            chemAudio.ensure()
            const s = state.current
            const h = s.held
            if (id.startsWith("jar:")) {
                const rid = id.slice(4)
                if (h?.kind === "beaker") return say("info", "إيدك مشغولة بالبيكر. حطه على الترابيزة الأول.")
                if (h?.kind === "reagent" && h.id === rid) {
                    setHeld(null)
                    chemAudio.clink()
                    return
                }
                return pickReagent(rid)
            }
            if (id === "goggles") {
                setGoggles(!s.goggles)
                chemAudio.clink()
                return say(s.goggles ? "warn" : "success", s.goggles ? "قلعت النضارة. متعملش أي تفاعل خطر من غيرها." : "لبست نضارة الأمان 👓 كده عينك في أمان.")
            }
            if (id === "splints") {
                if (h?.kind === "splint") {
                    setHeld(null)
                    return
                }
                if (h?.kind === "beaker") return say("info", "حط البيكر الأول.")
                setHeld({ kind: "splint" })
                setSplint("unlit")
                return say("info", "مسكت عود خشب. ولّعه من لهب البنزن وبعدين قرّبه من فوهة البيكر علشان تكشف الغاز.")
            }
            if (id === "sink") {
                if (h?.kind !== "beaker") return say("info", "ده الحوض. هات البيكر هنا لو عايز تفضيه وتبدأ من جديد.")
                const metal = (sim.c.na ?? 0) + (sim.c.k ?? 0) > 0.5
                if (metal) {
                    chemAudio.pop(1)
                    setTimeout(() => chemAudio.pop(0.8), 180)
                    say("danger", "غلط! متفضيش صوديوم أو بوتاسيوم في الحوض، هيتفاعل مع المية ويفرقع في المواسير. بيتخلص منه بكحول في المعمل.")
                }
                chemAudio.pour(1.1)
                sim.empty()
                flags.current.delete("pink")
                setBeakerAt("mat")
                setHeld(null)
                return say("info", "فضّيت البيكر وغسلته ورجّعته على الترابيزة نضيف.")
            }
            if (id === "mat") {
                if (h?.kind === "beaker") {
                    setBeakerAt("mat")
                    setHeld(null)
                    chemAudio.clink()
                }
                return
            }
            if (id === "beaker") {
                if (h?.kind === "reagent") {
                    const r = REAGENT[h.id]
                    return setDialog({ id: h.id, amount: r.def })
                }
                if (h?.kind === "splint") {
                    if (s.splint === "unlit") return say("info", "العود مش والع. ولّعه من البنزن الأول.")
                    const g = sim.gas
                    if (g.h2 > 1.5 && s.splint === "lit") {
                        chemAudio.squeakyPop()
                        g.h2 = 0
                        flags.current.add("test_h2")
                        flame.current = { ...flame.current, color: "#ffd27a", until: performance.now() + 300 }
                        return say("success", "فرقعة! 🔥 ده كشف غاز الهيدروجين: H₂ بيتحد مع أكسجين الهوا بسرعة. 2H₂ + O₂ → 2H₂O")
                    }
                    if (g.o2 > 1.5) {
                        setSplint("lit")
                        splintTimer.current = 0
                        flags.current.add("test_o2")
                        chemAudio.ignite()
                        return say("success", "العود ولّع تاني بقوة! ✨ ده كشف غاز الأكسجين: الأكسجين بيساعد على الاشتعال.")
                    }
                    if (g.co2 > 2 && s.splint === "lit") {
                        setSplint("ember")
                        flags.current.add("test_co2")
                        chemAudio.hiss()
                        return say("success", "العود انطفى! ده كشف ثاني أكسيد الكربون: CO₂ مبيساعدش على الاشتعال، وعلشان كده بيستخدم في طفايات الحريق.")
                    }
                    return say("info", "مفيش غاز كفاية يتكشف. لازم يكون فيه تفاعل بيطلّع غاز دلوقتي.")
                }
                if (!h) {
                    if (sim.fx.flame > 0.15) return say("warn", "استنى التفاعل يهدى الأول! متشيلش البيكر وفيه لهب.")
                    setBeakerAt("hand")
                    setHeld({ kind: "beaker" })
                    chemAudio.clink()
                    if (sim.temp > 60) say("warn", `البيكر سخن (${Math.round(sim.temp)}°C)! مسكته بالماسك، أوعى تمسكه بإيدك.`)
                    return
                }
                return
            }
            if (id === "burner") {
                const on = s.burnerOn
                if (h?.kind === "beaker") {
                    setBeakerAt("burner")
                    setHeld(null)
                    chemAudio.clink()
                    return say("info", on ? "البيكر على النار. راقب الحرارة في اللوحة." : "حطيت البيكر على حامل البنزن. ولّع النار علشان تسخّن.")
                }
                if (on && h?.kind === "splint") {
                    setSplint("lit")
                    splintTimer.current = 0
                    flags.current.add("splint_lit")
                    chemAudio.ignite()
                    return say("info", "العود ولّع 🔥 قرّبه من البيكر بسرعة.")
                }
                if (on && h?.kind === "reagent") {
                    const r = REAGENT[h.id]
                    if (h.id === "mg") {
                        flame.current = { ...flame.current, mgUntil: performance.now() + 3500 }
                        flags.current.add("mg_burn")
                        chemAudio.whoosh()
                        return say("warn", "الماغنسيوم بيحترق بضوء أبيض ساطع جداً! متبصش عليه مباشرة. الناتج رماد أبيض: أكسيد الماغنسيوم. 2Mg + O₂ → 2MgO")
                    }
                    if (r.flame) {
                        flame.current = { ...flame.current, color: r.flame, until: performance.now() + 4500 }
                        flags.current.add(`flame:${h.id}`)
                        chemAudio.hiss()
                        const names: Record<string, string> = { "#ffb020": "أصفر برتقاني (صوديوم)", "#38ff9a": "أخضر مزرق (نحاس)", "#c58cff": "بنفسجي فاتح (بوتاسيوم)", "#ff5a2a": "أحمر طوبي (كالسيوم)" }
                        return say("success", `كشف اللهب: ${r.ar} لونه ${names[r.flame] ?? "مميز"}. كل فلز بيطلّع ضوء بلون معين لما إلكتروناته تتهيج.`)
                    }
                }
                setBurnerOn(!on)
                if (!on) chemAudio.ignite()
                return say(on ? "info" : "warn", on ? "طفّيت البنزن." : "البنزن والع 🔥 خلي شعرك وهدومك بعيد عن اللهب.")
            }
        },
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [sim, say],
    )

    const onPutBack = useCallback(() => {
        const h = state.current.held
        if (!h) return
        if (h.kind === "beaker") setBeakerAt("mat")
        setHeld(null)
        chemAudio.clink()
    }, [])

    const confirmAdd = () => {
        if (!dialog) return
        const r = REAGENT[dialog.id]
        const amt = Math.max(r.min, Math.min(r.max, dialog.amount))
        if (r.kind === "solid") chemAudio.clink()
        else chemAudio.pour(Math.min(1.6, 0.4 + amt / 150))
        say("info", `ضفت ${fmt(amt)} ${r.unit} ${r.ar}.`)
        if (!goggles && r.hazards.some((x) => x === "water" || x === "corrosive")) say("warn", "انت شغال من غير نضارة! أي رذاذ ممكن يأذي عينك.")
        handleEvents(sim.add(r.id, amt))
        setDialog(null)
    }

    // ---------------- hover prompt ----------------
    const prompt = (() => {
        if (!hover) return null
        const h = held
        if (hover.startsWith("jar:")) {
            const r = REAGENT[hover.slice(4)]
            if (!r) return null
            if (h?.kind === "reagent" && h.id === r.id) return `رجّع ${r.ar} مكانه`
            if (h?.kind === "beaker") return `${r.ar} (حط البيكر الأول)`
            return `${h ? "بدّل بـ" : "خد"} ${r.ar}`
        }
        if (hover === "beaker") {
            if (h?.kind === "reagent") return `ضيف ${REAGENT[h.id].ar} للبيكر`
            if (h?.kind === "splint") return splint === "unlit" ? "العود مش والع" : "قرّب العود من البيكر (كشف الغاز)"
            return "شيل البيكر"
        }
        if (hover === "burner") {
            if (h?.kind === "beaker") return "حط البيكر على حامل البنزن"
            if (burnerOn && h?.kind === "splint") return "ولّع العود"
            if (burnerOn && h?.kind === "reagent" && h.id === "mg") return "دخّل الماغنسيوم في اللهب"
            if (burnerOn && h?.kind === "reagent" && REAGENT[h.id].flame) return `كشف لهب: ${REAGENT[h.id].ar}`
            return burnerOn ? "اطفي البنزن" : "ولّع البنزن"
        }
        if (hover === "mat") return h?.kind === "beaker" ? "حط البيكر هنا" : null
        if (hover === "sink") return h?.kind === "beaker" ? "فضّي البيكر واغسله" : "الحوض"
        if (hover === "goggles") return goggles ? "اقلع النضارة" : "البس نضارة الأمان"
        if (hover === "splints") return h?.kind === "splint" ? "رجّع العود" : "خد عود خشب"
        return null
    })()

    const heldLabel =
        held?.kind === "reagent" ? `🧴 ${REAGENT[held.id].ar}` : held?.kind === "beaker" ? "🧪 البيكر" : held?.kind === "splint" ? `🪵 عود خشب ${splint === "lit" ? "(والع)" : splint === "ember" ? "(متوهج)" : ""}` : null

    // ---------------- readout ----------------
    const ph = sim.pH()
    const contents = Object.entries(sim.c)
        .filter(([sp, v]) => sp !== "water" && v > 0.05 && SPECIES[sp])
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)

    const paused = intro || !!dialog

    if (ok === false)
        return (
            <div className="flex-1 flex items-center justify-center p-6 text-center" dir="rtl">
                <p className="font-bold">جهازك مش بيدعم WebGL، فالمعمل ثلاثي الأبعاد مش هيشتغل عليه. جرّب متصفح Chrome أو جهاز تاني.</p>
            </div>
        )

    return (
        <div className="relative flex-1 w-full h-full overflow-hidden rounded-[1.8rem] bg-slate-200 select-none" dir="rtl">
            {ok && (
                <Canvas
                    shadows={quality === "high"}
                    dpr={quality === "high" ? [1, 1.75] : [0.8, 1]}
                    camera={{ fov: 70, near: 0.05, far: 60, position: [0, 1.65, 2.6] }}
                    gl={{ antialias: quality === "high" }}
                    className="!absolute inset-0 touch-none"
                >
                    <LabScene
                        sim={sim}
                        held={held}
                        beakerAt={beakerAt}
                        burnerOn={burnerOn}
                        goggles={goggles}
                        splint={splint}
                        paused={paused}
                        input={input}
                        flame={flame}
                        onHover={setHover}
                        onInteract={onInteract}
                        onPutBack={onPutBack}
                        onTick={onTick}
                        quality={quality}
                    />
                </Canvas>
            )}

            {/* goggles rim */}
            {goggles && <div className="pointer-events-none absolute inset-0 rounded-[1.8rem] shadow-[inset_0_0_60px_18px_rgba(14,165,233,0.35)]" />}

            {/* crosshair + prompt */}
            {(input.current.locked || isTouch) && (
                <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
                    <div className={`w-3 h-3 rounded-full border-2 ${hover ? "border-emerald-400 bg-emerald-400/40 scale-150" : "border-white/90"} transition-transform shadow`} />
                </div>
            )}
            {prompt && !paused && (
                <div className="pointer-events-none absolute left-1/2 -translate-x-1/2 bottom-24 md:bottom-20 bg-slate-900/85 text-white text-sm md:text-base font-bold px-4 py-2 rounded-xl shadow-lg whitespace-nowrap">
                    <span className="bg-white text-slate-900 rounded-md px-1.5 py-0.5 text-xs ml-2">{isTouch ? "اضغط" : "E / كليك"}</span>
                    {prompt}
                </div>
            )}
            {heldLabel && !paused && (
                <div className="absolute left-1/2 -translate-x-1/2 bottom-3 flex items-center gap-2 bg-white/95 text-slate-900 text-sm font-bold px-3 py-1.5 rounded-xl shadow-lg">
                    <span>في إيدك: {heldLabel}</span>
                    <button onClick={onPutBack} className="bg-slate-900 text-white rounded-lg px-2 py-0.5 text-xs">
                        رجّعه {isTouch ? "" : "(Q)"}
                    </button>
                </div>
            )}

            {/* top-left tools */}
            <div className="absolute top-3 left-3 flex flex-col gap-2 z-10" dir="rtl">
                {!isTouch && (
                    <button onClick={() => input.current.requestLock?.()} className="bg-slate-900/90 text-white text-xs font-bold px-3 py-2 rounded-xl shadow hover:bg-slate-800">
                        🎮 وضع اللعبة (الماوس)
                    </button>
                )}
                <div className="flex gap-2">
                    <button onClick={() => setMuted((m) => !m)} className="bg-white/95 text-slate-900 text-xs font-bold px-3 py-2 rounded-xl shadow" title="الصوت">
                        {muted ? "🔇" : "🔊"}
                    </button>
                    <button onClick={() => setQuality((q) => (q === "high" ? "low" : "high"))} className="bg-white/95 text-slate-900 text-xs font-bold px-3 py-2 rounded-xl shadow">
                        {quality === "high" ? "جودة عالية" : "جودة خفيفة"}
                    </button>
                    <button onClick={() => setIntro(true)} className="bg-white/95 text-slate-900 text-xs font-bold px-3 py-2 rounded-xl shadow">
                        ؟
                    </button>
                </div>
            </div>

            {/* guide panel */}
            <div className="absolute top-3 right-3 z-10 w-[min(340px,calc(100%-1.5rem))] max-h-[calc(100%-6rem)] flex flex-col gap-2">
                <div className="bg-white/95 backdrop-blur rounded-2xl shadow-xl border border-slate-200 overflow-hidden">
                    <button onClick={() => setGuideOpen((o) => !o)} className="w-full flex items-center justify-between gap-2 px-3 py-2 bg-emerald-600 text-white">
                        <span className="font-black text-sm">👨‍🔬 المرشد</span>
                        <span className="text-xs">{guideOpen ? "▲" : "▼"}</span>
                    </button>
                    {guideOpen && (
                        <div className="p-3 space-y-2 max-h-[45vh] overflow-y-auto">
                            <select value={expId} onChange={(e) => startExperiment(e.target.value)} className="w-full text-sm font-bold border border-slate-300 rounded-lg px-2 py-1.5 bg-white text-slate-900">
                                {EXPERIMENTS.map((e) => (
                                    <option key={e.id} value={e.id}>
                                        {e.icon} {e.ar}
                                    </option>
                                ))}
                            </select>
                            {exp.steps.length > 0 && (
                                <ol className="space-y-1">
                                    {exp.steps.map((st, i) => {
                                        const done = doneSteps.includes(i)
                                        const current = !done && exp.steps.findIndex((_, j) => !doneSteps.includes(j)) === i
                                        return (
                                            <li key={i} className={`text-xs leading-relaxed rounded-lg px-2 py-1 ${done ? "text-emerald-700 line-through opacity-70" : current ? "bg-emerald-50 text-emerald-950 font-bold border border-emerald-300" : "text-slate-500"}`}>
                                                {done ? "✓" : current ? "◀" : "•"} {st.ar}
                                            </li>
                                        )
                                    })}
                                </ol>
                            )}
                        </div>
                    )}
                </div>
                <div className="flex flex-col gap-1.5 overflow-y-auto">
                    {msgs.slice(0, 2).map((m, i) => (
                        <div key={m.id} className={`border rounded-xl px-3 py-2 text-xs leading-relaxed shadow ${KIND_STYLE[m.kind]} ${i > 0 ? "opacity-75" : ""}`}>
                            <span className="ml-1">{KIND_ICON[m.kind]}</span>
                            {m.text}
                            {m.eq && (
                                <div dir="ltr" className="mt-1 font-mono font-bold text-[13px] text-center bg-white/70 rounded-md py-0.5">
                                    {m.eq}
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            </div>

            {/* beaker readout */}
            <div className={`absolute left-3 z-10 ${isTouch ? "bottom-40" : "bottom-3"} w-[230px]`}>
                <div className="bg-white/95 rounded-2xl shadow-xl border border-slate-200 overflow-hidden text-slate-900">
                    <button onClick={() => setReadoutOpen((o) => !o)} className="w-full flex items-center justify-between px-3 py-1.5 bg-sky-700 text-white text-sm font-black">
                        <span>🧪 البيكر</span>
                        <span className="text-xs">{readoutOpen ? "▼" : "▲"}</span>
                    </button>
                    {readoutOpen && (
                        <div className="p-2.5 text-xs space-y-1.5">
                            <div className="grid grid-cols-3 gap-1 text-center">
                                <div className={`rounded-lg py-1 ${sim.temp > 60 ? "bg-red-100 text-red-800" : "bg-slate-100"}`}>
                                    <div className="text-[10px] text-slate-500">الحرارة</div>
                                    <b>{fmt(sim.temp, 0)}°C</b>
                                </div>
                                <div className="rounded-lg py-1 bg-slate-100">
                                    <div className="text-[10px] text-slate-500">الحجم</div>
                                    <b>
                                        {fmt(sim.volume(), 0)}/{CAPACITY}
                                    </b>
                                </div>
                                <div className="rounded-lg py-1 bg-slate-100">
                                    <div className="text-[10px] text-slate-500">pH</div>
                                    <b>{ph === null ? "—" : fmt(ph, 1)}</b>
                                </div>
                            </div>
                            <div className="text-[11px] text-slate-500">
                                المكان: {beakerAt === "burner" ? (burnerOn ? "على النار 🔥" : "على حامل البنزن") : beakerAt === "hand" ? "في إيدك" : "على الترابيزة"}
                            </div>
                            {sim.isEmpty() ? (
                                <div className="text-slate-500">فاضي</div>
                            ) : (
                                <ul className="space-y-0.5">
                                    {sim.water > 0.5 && <li>💧 ماء: {fmt(sim.water, 0)} مل</li>}
                                    {contents.map(([sp, v]) => {
                                        const s = SPECIES[sp]
                                        const val = sp === "phenol" ? `${fmt(v, 0)} نقطة` : sp === "soap" ? `${fmt(v, 0)} مل` : s.molar ? `${fmt((v * s.molar) / 1000, 2)} جم` : `${fmt(v, 1)} مللي مول`
                                        return (
                                            <li key={sp}>
                                                • {s.ar}: {val}
                                            </li>
                                        )
                                    })}
                                </ul>
                            )}
                            {(sim.gas.h2 > 1.5 || sim.gas.o2 > 1.5 || sim.gas.co2 > 2) && (
                                <div className="text-[11px] font-bold text-amber-700">
                                    غاز طالع: {[sim.gas.h2 > 1.5 && "H₂", sim.gas.o2 > 1.5 && "O₂", sim.gas.co2 > 2 && "CO₂"].filter(Boolean).join(" ، ")}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>

            {/* touch controls */}
            {isTouch && !paused && <TouchControls input={input} onAction={() => input.current.aimId && onInteract(input.current.aimId)} />}

            {/* amount dialog */}
            {dialog && (
                <AmountDialog
                    id={dialog.id}
                    amount={dialog.amount}
                    goggles={goggles}
                    onChange={(a) => setDialog({ ...dialog, amount: a })}
                    onCancel={() => setDialog(null)}
                    onConfirm={confirmAdd}
                />
            )}

            {/* intro */}
            {intro && (
                <div className="absolute inset-0 z-30 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
                    <div className="bg-white text-slate-900 rounded-3xl shadow-2xl max-w-lg w-full p-5 md:p-6 space-y-4 max-h-full overflow-y-auto">
                        <h2 className="text-2xl font-black">🧪 معمل الكيمياء</h2>
                        <p className="text-sm text-slate-600 leading-relaxed">معمل حقيقي تتحرك فيه بنفسك: تجيب المواد من على الرفوف، تحدد الكمية، تسخّن على البنزن، وتشوف التفاعل قدامك. أنا المرشد، هقولك الخطوات وأنبهك للخطر.</p>
                        <div className="grid grid-cols-2 gap-2 text-sm">
                            {(isTouch
                                ? [
                                      ["🕹️", "الدايرة تحت: اتحرك"],
                                      ["👆", "اسحب بصباعك: بص حواليك"],
                                      ["✋", "اضغط على أي حاجة: خدها / استخدمها"],
                                      ["↩️", "زرار رجّعه: ترجّع اللي في إيدك"],
                                  ]
                                : [
                                      ["⌨️", "W A S D: اتحرك (Shift للجري)"],
                                      ["🖱️", "اسحب بالماوس: بص حواليك"],
                                      ["👆", "كليك أو E: خد / استخدم"],
                                      ["↩️", "Q: رجّع اللي في إيدك"],
                                      ["🔍", "Z أو كليك يمين: قرّب الصورة"],
                                      ["🎮", "وضع اللعبة: الماوس يلف الكاميرا"],
                                  ]
                            ).map(([i, t]) => (
                                <div key={t} className="bg-slate-100 rounded-xl px-3 py-2 font-semibold">
                                    {i} {t}
                                </div>
                            ))}
                        </div>
                        <div>
                            <div className="text-sm font-black mb-2">اختار تجربة (وأنا هوجهك فيها):</div>
                            <div className="grid grid-cols-2 gap-2">
                                {EXPERIMENTS.map((e) => (
                                    <button
                                        key={e.id}
                                        onClick={() => {
                                            startExperiment(e.id)
                                            setIntro(false)
                                            chemAudio.ensure()
                                        }}
                                        className={`text-right text-sm font-bold rounded-xl px-3 py-2 border-2 transition ${expId === e.id ? "border-emerald-500 bg-emerald-50" : "border-slate-200 hover:border-emerald-400"}`}
                                    >
                                        {e.icon} {e.ar}
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}

// ---------------- amount dialog ----------------
function AmountDialog({ id, amount, goggles, onChange, onCancel, onConfirm }: { id: string; amount: number; goggles: boolean; onChange: (a: number) => void; onCancel: () => void; onConfirm: () => void }) {
    const r = REAGENT[id]
    const over = r.safeMax !== undefined && amount > r.safeMax
    const presets = [r.min, r.def, Math.round(((r.def + r.max) / 2) / r.step) * r.step].filter((v, i, a) => a.indexOf(v) === i && v <= r.max)
    useEffect(() => {
        const k = (e: KeyboardEvent) => {
            if (e.key === "Enter") onConfirm()
            if (e.key === "Escape") onCancel()
        }
        window.addEventListener("keydown", k)
        return () => window.removeEventListener("keydown", k)
    }, [onConfirm, onCancel])
    return (
        <div className="absolute inset-0 z-20 bg-slate-950/50 flex items-center justify-center p-4">
            <div className="bg-white text-slate-900 rounded-3xl shadow-2xl w-full max-w-sm p-5 space-y-4">
                <div>
                    <div className="text-xs text-slate-500 font-bold">هتضيف للبيكر</div>
                    <h3 className="text-xl font-black">{r.ar}</h3>
                    <div dir="ltr" className="text-right font-mono text-slate-600">
                        {r.formula}
                    </div>
                    {r.hazards.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-2">
                            {r.hazards.map((h) => (
                                <span key={h} className="text-[11px] font-bold bg-red-100 text-red-800 rounded-full px-2 py-0.5">
                                    ⚠ {HAZARD_AR[h]}
                                </span>
                            ))}
                        </div>
                    )}
                </div>
                <div>
                    <div className="flex items-end justify-between mb-2">
                        <span className="text-sm font-bold">الكمية</span>
                        <span className="text-3xl font-black text-emerald-700">
                            {fmt(amount, 2)} <span className="text-base">{r.unit}</span>
                        </span>
                    </div>
                    <input
                        type="range"
                        min={r.min}
                        max={r.max}
                        step={r.step}
                        value={amount}
                        onChange={(e) => onChange(Number(e.target.value))}
                        className="w-full accent-emerald-600"
                        dir="ltr"
                    />
                    <div className="flex gap-2 mt-2">
                        {presets.map((p) => (
                            <button key={p} onClick={() => onChange(p)} className="flex-1 text-xs font-bold bg-slate-100 hover:bg-slate-200 rounded-lg py-1.5">
                                {fmt(p, 2)} {r.unit}
                            </button>
                        ))}
                        <input
                            type="number"
                            min={r.min}
                            max={r.max}
                            step={r.step}
                            value={amount}
                            onChange={(e) => onChange(Number(e.target.value) || r.min)}
                            className="w-20 text-sm font-bold border border-slate-300 rounded-lg px-2"
                            dir="ltr"
                        />
                    </div>
                </div>
                <div className={`text-xs leading-relaxed rounded-xl px-3 py-2 border ${over ? "bg-red-50 border-red-400 text-red-900 font-bold" : "bg-sky-50 border-sky-200 text-sky-950"}`}>
                    👨‍🔬 {over ? r.danger : r.tip}
                    {!goggles && r.hazards.length > 0 && <div className="mt-1 text-red-700 font-bold">انت مش لابس نضارة الأمان!</div>}
                </div>
                <div className="flex gap-2">
                    <button onClick={onConfirm} className={`flex-1 font-black rounded-xl py-2.5 text-white ${over ? "bg-red-600 hover:bg-red-700" : "bg-emerald-600 hover:bg-emerald-700"}`}>
                        {over ? "ضيف على مسؤوليتي" : "ضيف"}
                    </button>
                    <button onClick={onCancel} className="px-4 font-bold rounded-xl py-2.5 bg-slate-100 hover:bg-slate-200">
                        إلغاء
                    </button>
                </div>
            </div>
        </div>
    )
}

// ---------------- touch joystick ----------------
export function TouchControls({ input, onAction }: { input: React.MutableRefObject<InputState>; onAction: () => void }) {
    const base = useRef<HTMLDivElement>(null)
    const [knob, setKnob] = useState({ x: 0, y: 0 })
    const active = useRef<number | null>(null)
    const update = (e: React.PointerEvent) => {
        const r = base.current!.getBoundingClientRect()
        let x = (e.clientX - (r.left + r.width / 2)) / (r.width / 2)
        let y = (e.clientY - (r.top + r.height / 2)) / (r.height / 2)
        const l = Math.hypot(x, y)
        if (l > 1) {
            x /= l
            y /= l
        }
        setKnob({ x, y })
        input.current.move = { x, y: -y }
    }
    const end = () => {
        active.current = null
        setKnob({ x: 0, y: 0 })
        input.current.move = { x: 0, y: 0 }
    }
    useEffect(() => () => {
        input.current.move = { x: 0, y: 0 }
    }, [input])
    return (
        <>
            <div
                ref={base}
                className="absolute bottom-4 left-4 w-28 h-28 rounded-full bg-white/30 border-2 border-white/70 backdrop-blur z-20 touch-none"
                onPointerDown={(e) => {
                    active.current = e.pointerId
                    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
                    update(e)
                }}
                onPointerMove={(e) => active.current === e.pointerId && update(e)}
                onPointerUp={end}
                onPointerCancel={end}
            >
                <div className="absolute w-12 h-12 rounded-full bg-white shadow-lg left-1/2 top-1/2" style={{ transform: `translate(calc(-50% + ${knob.x * 32}px), calc(-50% + ${knob.y * 32}px))` }} />
            </div>
            <button onClick={onAction} className="absolute bottom-6 right-6 w-16 h-16 rounded-full bg-emerald-600 text-white font-black text-lg shadow-xl z-20 border-4 border-white/80">
                ✋
            </button>
        </>
    )
}

export default ChemLab
