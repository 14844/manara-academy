"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { Crop, RotateCw, Pencil, Type, Undo2, Loader2, Check, Maximize } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"

/**
 * Edit a photo before uploading it: crop, rotate, draw and write on it. Everything happens in the browser;
 * the result is one JPEG (max 1600px), so it uploads fast even on a weak connection.
 * Coordinates are kept normalised (0..1) in the rotated image, so rotating keeps drawings and crop in place.
 */

type Pt = [number, number]
type Op = { k: "pen"; color: string; w: number; pts: Pt[] } | { k: "text"; color: string; size: number; x: number; y: number; text: string }
type Rect = { x: number; y: number; w: number; h: number }
type State = { rot: number; crop: Rect; ops: Op[] }
type Tool = "none" | "crop" | "pen" | "text"

const FULL: Rect = { x: 0, y: 0, w: 1, h: 1 }
const COLORS = [
    { c: "#e11d48", n: "أحمر" },
    { c: "#2563eb", n: "أزرق" },
    { c: "#111827", n: "أسود" },
]
const MAX_SRC = 2400
const MAX_OUT = 1600
const MIN_CROP = 0.08

const rotPt = ([x, y]: Pt): Pt => [1 - y, x]
const rotRect = (r: Rect): Rect => ({ x: 1 - (r.y + r.h), y: r.x, w: r.h, h: r.w })

export function PhotoEditor({ file, onClose, onDone, busy }: { file: File | null; onClose: () => void; onDone: (b: Blob) => void; busy?: boolean }) {
    const [src, setSrc] = useState<HTMLCanvasElement | null>(null)
    const [st, setSt] = useState<State>({ rot: 0, crop: FULL, ops: [] })
    const [hist, setHist] = useState<State[]>([])
    const [tool, setTool] = useState<Tool>("none")
    const [color, setColor] = useState(COLORS[0].c)
    const [boxW, setBoxW] = useState(0)
    const [pending, setPending] = useState<{ x: number; y: number; px: number; py: number } | null>(null)
    const [txt, setTxt] = useState("")
    const [err, setErr] = useState("")
    const box = useRef<HTMLDivElement>(null)
    const cv = useRef<HTMLCanvasElement>(null)
    const live = useRef<Op | null>(null)
    const drag = useRef<{ mode: string; sx: number; sy: number; r: Rect } | null>(null)

    // load + downscale the picked file
    useEffect(() => {
        setSrc(null)
        setErr("")
        setSt({ rot: 0, crop: FULL, ops: [] })
        setHist([])
        setTool("none")
        setPending(null)
        if (!file) return
        const url = URL.createObjectURL(file)
        const img = new Image()
        img.onload = () => {
            const s = Math.min(1, MAX_SRC / Math.max(img.naturalWidth, img.naturalHeight))
            const c = document.createElement("canvas")
            c.width = Math.max(1, Math.round(img.naturalWidth * s))
            c.height = Math.max(1, Math.round(img.naturalHeight * s))
            c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height)
            setSrc(c)
            URL.revokeObjectURL(url)
        }
        img.onerror = () => setErr("الصورة دي مش راضية تفتح. جرّب صورة تانية.")
        img.src = url
        return () => URL.revokeObjectURL(url)
    }, [file])

    useEffect(() => {
        const el = box.current
        if (!el) return
        const ro = new ResizeObserver(() => setBoxW(el.clientWidth))
        ro.observe(el)
        setBoxW(el.clientWidth)
        return () => ro.disconnect()
    }, [src])

    const rw = src ? (st.rot % 2 ? src.height : src.width) : 1
    const rh = src ? (st.rot % 2 ? src.width : src.height) : 1
    const region = tool === "crop" ? FULL : st.crop
    const aspect = (region.w * rw) / (region.h * rh)
    const maxH = typeof window !== "undefined" ? Math.min(window.innerHeight * 0.55, 560) : 480
    const dispW = Math.max(1, Math.min(boxW, maxH * aspect))
    const dispH = dispW / aspect

    /** draw the rotated image (+ drawings) for `reg` onto a W×H canvas */
    const paint = useCallback(
        (ctx: CanvasRenderingContext2D, W: number, H: number, s: State, reg: Rect, extra?: Op | null) => {
            if (!src) return
            const RW = s.rot % 2 ? src.height : src.width
            const RH = s.rot % 2 ? src.width : src.height
            const unit = Math.max(RW, RH)
            ctx.save()
            ctx.clearRect(0, 0, W, H)
            ctx.fillStyle = "#fff"
            ctx.fillRect(0, 0, W, H)
            const sx = W / (reg.w * RW)
            const sy = H / (reg.h * RH)
            ctx.scale(sx, sy)
            ctx.translate(-reg.x * RW, -reg.y * RH)
            ctx.save()
            if (s.rot === 1) {
                ctx.translate(RW, 0)
                ctx.rotate(Math.PI / 2)
            } else if (s.rot === 2) {
                ctx.translate(RW, RH)
                ctx.rotate(Math.PI)
            } else if (s.rot === 3) {
                ctx.translate(0, RH)
                ctx.rotate(-Math.PI / 2)
            }
            ctx.drawImage(src, 0, 0)
            ctx.restore()
            for (const op of extra ? [...s.ops, extra] : s.ops) {
                if (op.k === "pen") {
                    ctx.strokeStyle = op.color
                    ctx.lineWidth = op.w * unit
                    ctx.lineCap = "round"
                    ctx.lineJoin = "round"
                    ctx.beginPath()
                    op.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x * RW, y * RH) : ctx.moveTo(x * RW, y * RH)))
                    if (op.pts.length === 1) ctx.lineTo(op.pts[0][0] * RW + 0.1, op.pts[0][1] * RH)
                    ctx.stroke()
                } else {
                    const px = op.size * unit
                    ctx.font = `bold ${px}px Tahoma, Arial, sans-serif`
                    ctx.direction = /[\u0600-\u06FF]/.test(op.text) ? "rtl" : "ltr"
                    ctx.textAlign = "center"
                    ctx.textBaseline = "middle"
                    ctx.lineWidth = px * 0.18
                    ctx.strokeStyle = "rgba(255,255,255,.9)"
                    ctx.lineJoin = "round"
                    ctx.strokeText(op.text, op.x * RW, op.y * RH)
                    ctx.fillStyle = op.color
                    ctx.fillText(op.text, op.x * RW, op.y * RH)
                }
            }
            ctx.restore()
        },
        [src],
    )

    const redraw = useCallback(() => {
        const c = cv.current
        if (!c || !src) return
        const dpr = Math.min(2, window.devicePixelRatio || 1)
        c.width = Math.round(dispW * dpr)
        c.height = Math.round(dispH * dpr)
        const ctx = c.getContext("2d")!
        paint(ctx, c.width, c.height, st, region, live.current)
        if (tool === "crop") {
            const r = st.crop
            const X = r.x * c.width,
                Y = r.y * c.height,
                Wd = r.w * c.width,
                Ht = r.h * c.height
            ctx.fillStyle = "rgba(0,0,0,.45)"
            ctx.fillRect(0, 0, c.width, Y)
            ctx.fillRect(0, Y + Ht, c.width, c.height - Y - Ht)
            ctx.fillRect(0, Y, X, Ht)
            ctx.fillRect(X + Wd, Y, c.width - X - Wd, Ht)
            ctx.strokeStyle = "#fff"
            ctx.lineWidth = 2 * dpr
            ctx.strokeRect(X, Y, Wd, Ht)
            ctx.fillStyle = "#fff"
            const hs = 14 * dpr
            for (const [hx, hy] of [
                [X, Y],
                [X + Wd, Y],
                [X, Y + Ht],
                [X + Wd, Y + Ht],
            ])
                ctx.fillRect(hx - hs / 2, hy - hs / 2, hs, hs)
        }
    }, [src, dispW, dispH, paint, st, region, tool])

    useEffect(() => {
        redraw()
    }, [redraw])

    const push = (next: State) => {
        setHist((h) => [...h.slice(-30), st])
        setSt(next)
    }
    const undo = () => {
        setHist((h) => {
            if (!h.length) return h
            setSt(h[h.length - 1])
            return h.slice(0, -1)
        })
        setPending(null)
    }
    const rotate = () => {
        push({ rot: (st.rot + 1) % 4, crop: rotRect(st.crop), ops: st.ops.map((o) => (o.k === "pen" ? { ...o, pts: o.pts.map(rotPt) } : { ...o, ...(([x, y]) => ({ x, y }))(rotPt([o.x, o.y])) })) })
        setPending(null)
    }

    // pointer → normalised point in the rotated image
    const toImg = (e: React.PointerEvent) => {
        const b = cv.current!.getBoundingClientRect()
        const px = (e.clientX - b.left) / b.width
        const py = (e.clientY - b.top) / b.height
        return { px, py, x: region.x + px * region.w, y: region.y + py * region.h, bx: e.clientX - b.left, by: e.clientY - b.top }
    }

    const down = (e: React.PointerEvent) => {
        if (!src) return
        const p = toImg(e)
        if (tool === "pen") {
            ;(e.target as Element).setPointerCapture(e.pointerId)
            live.current = { k: "pen", color, w: 0.006, pts: [[p.x, p.y]] }
            redraw()
        } else if (tool === "text") {
            setPending({ x: p.x, y: p.y, px: p.bx, py: p.by })
            setTxt("")
        } else if (tool === "crop") {
            const r = st.crop
            const near = (ax: number, ay: number) => Math.abs(p.px - ax) * dispW < 26 && Math.abs(p.py - ay) * dispH < 26
            const mode = near(r.x, r.y) ? "tl" : near(r.x + r.w, r.y) ? "tr" : near(r.x, r.y + r.h) ? "bl" : near(r.x + r.w, r.y + r.h) ? "br" : p.px > r.x && p.px < r.x + r.w && p.py > r.y && p.py < r.y + r.h ? "move" : ""
            if (!mode) return
            ;(e.target as Element).setPointerCapture(e.pointerId)
            drag.current = { mode, sx: p.px, sy: p.py, r }
            setHist((h) => [...h.slice(-30), st])
        }
    }
    const move = (e: React.PointerEvent) => {
        if (tool === "pen" && live.current?.k === "pen") {
            const p = toImg(e)
            live.current.pts.push([Math.min(1, Math.max(0, p.x)), Math.min(1, Math.max(0, p.y))])
            redraw()
        } else if (tool === "crop" && drag.current) {
            const p = toImg(e)
            const { mode, sx, sy, r } = drag.current
            const dx = p.px - sx,
                dy = p.py - sy
            let { x, y, w, h } = r
            if (mode === "move") {
                x = Math.min(1 - w, Math.max(0, x + dx))
                y = Math.min(1 - h, Math.max(0, y + dy))
            } else {
                if (mode.includes("l")) {
                    const nx = Math.min(x + w - MIN_CROP, Math.max(0, x + dx))
                    w = w + (x - nx)
                    x = nx
                }
                if (mode.includes("r")) w = Math.min(1 - x, Math.max(MIN_CROP, w + dx))
                if (mode.includes("t")) {
                    const ny = Math.min(y + h - MIN_CROP, Math.max(0, y + dy))
                    h = h + (y - ny)
                    y = ny
                }
                if (mode.includes("b")) h = Math.min(1 - y, Math.max(MIN_CROP, h + dy))
            }
            setSt((s) => ({ ...s, crop: { x, y, w, h } }))
        }
    }
    const up = () => {
        if (live.current) {
            const op = live.current
            live.current = null
            push({ ...st, ops: [...st.ops, op] })
        }
        drag.current = null
    }

    const placeText = () => {
        const t = txt.trim()
        if (pending && t) push({ ...st, ops: [...st.ops, { k: "text", color, size: 0.04, x: pending.x, y: pending.y, text: t.slice(0, 120) }] })
        setPending(null)
        setTxt("")
    }

    const finish = () => {
        if (!src) return
        const c = st.crop
        let W = c.w * rw,
            H = c.h * rh
        const s = Math.min(1, MAX_OUT / Math.max(W, H))
        W = Math.max(1, Math.round(W * s))
        H = Math.max(1, Math.round(H * s))
        const out = document.createElement("canvas")
        out.width = W
        out.height = H
        paint(out.getContext("2d")!, W, H, st, c)
        out.toBlob((b) => b && onDone(b), "image/jpeg", 0.85)
    }

    const tools: { k: Tool | "rotate" | "undo"; label: string; Icon: any; disabled?: boolean }[] = [
        { k: "crop", label: "قص", Icon: Crop },
        { k: "rotate", label: "لف", Icon: RotateCw },
        { k: "pen", label: "قلم", Icon: Pencil },
        { k: "text", label: "نص", Icon: Type },
        { k: "undo", label: "تراجع", Icon: Undo2, disabled: !hist.length },
    ]

    return (
        <Dialog open={!!file} onOpenChange={(o) => !o && !busy && onClose()}>
            <DialogContent className="font-arabic sm:max-w-2xl w-[calc(100%-1rem)] max-h-[96vh] overflow-y-auto p-3 sm:p-5 gap-3" dir="rtl" onOpenAutoFocus={(e) => e.preventDefault()}>
                <DialogHeader className="text-right space-y-0.5">
                    <DialogTitle className="text-lg">جهّز الصورة قبل الرفع</DialogTitle>
                    <DialogDescription className="text-right text-xs">قصها على الإجابة بس، ولفها لو مقلوبة، واكتب عليها لو حابب.</DialogDescription>
                </DialogHeader>

                <div ref={box} className="relative w-full rounded-xl bg-muted/60 flex items-center justify-center overflow-hidden" style={{ minHeight: 200 }}>
                    {err ? (
                        <p className="p-8 text-sm text-center text-muted-foreground font-bold">{err}</p>
                    ) : !src ? (
                        <Loader2 className="h-6 w-6 animate-spin text-primary" />
                    ) : (
                        <div className="relative" style={{ width: dispW, height: dispH }}>
                            <canvas
                                ref={cv}
                                onPointerDown={down}
                                onPointerMove={move}
                                onPointerUp={up}
                                onPointerCancel={up}
                                style={{ width: dispW, height: dispH, touchAction: tool === "none" ? "auto" : "none", cursor: tool === "pen" ? "crosshair" : tool === "text" ? "text" : tool === "crop" ? "move" : "default" }}
                                className="block"
                            />
                            {pending && (
                                <div className="absolute z-10 flex items-center gap-1 rounded-xl bg-background shadow-lg border p-1" style={{ left: Math.min(Math.max(0, pending.px - 110), Math.max(0, dispW - 220)), top: Math.min(Math.max(0, pending.py - 22), Math.max(0, dispH - 44)), width: 220 }}>
                                    <input
                                        autoFocus
                                        value={txt}
                                        onChange={(e) => setTxt(e.target.value)}
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter") placeText()
                                            if (e.key === "Escape") setPending(null)
                                        }}
                                        placeholder="اكتب هنا"
                                        className="flex-1 min-w-0 bg-transparent outline-none px-2 text-sm"
                                    />
                                    <button type="button" onClick={placeText} className="h-8 w-8 rounded-lg bg-primary text-primary-foreground flex items-center justify-center" title="حطه">
                                        <Check className="h-4 w-4" />
                                    </button>
                                </div>
                            )}
                        </div>
                    )}
                </div>

                <div className="grid grid-cols-5 gap-1.5">
                    {tools.map((t) => {
                        const active = t.k === tool
                        return (
                            <button
                                key={t.k}
                                type="button"
                                disabled={!src || t.disabled}
                                onClick={() => {
                                    setPending(null)
                                    if (t.k === "rotate") rotate()
                                    else if (t.k === "undo") undo()
                                    else setTool(tool === t.k ? "none" : (t.k as Tool))
                                }}
                                className={`h-14 rounded-xl flex flex-col items-center justify-center gap-1 text-xs font-bold transition disabled:opacity-40 ${active ? "bg-primary text-primary-foreground" : "bg-muted/70 hover:bg-muted"}`}
                            >
                                <t.Icon className="h-4 w-4" />
                                {t.label}
                            </button>
                        )
                    })}
                </div>

                <div className="min-h-9 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    {tool === "crop" && (
                        <>
                            <span className="flex-1">اسحب الأطراف البيضا علشان تحدد الإجابة، أو اسحب المربع كله.</span>
                            <button type="button" onClick={() => push({ ...st, crop: FULL })} className="h-8 rounded-lg bg-muted px-3 font-bold text-foreground flex items-center gap-1.5">
                                <Maximize className="h-3.5 w-3.5" /> الصورة كاملة
                            </button>
                            <button type="button" onClick={() => setTool("none")} className="h-8 rounded-lg bg-primary text-primary-foreground px-3 font-bold flex items-center gap-1.5">
                                <Check className="h-3.5 w-3.5" /> خلصت القص
                            </button>
                        </>
                    )}
                    {(tool === "pen" || tool === "text") && (
                        <>
                            <span className="flex-1">{tool === "pen" ? "ارسم بصباعك أو بالماوس." : "دوس على المكان اللي عايز تكتب فيه."}</span>
                            {COLORS.map((c) => (
                                <button key={c.c} type="button" onClick={() => setColor(c.c)} title={c.n} aria-label={c.n} className={`h-8 w-8 rounded-full transition ${color === c.c ? "ring-2 ring-offset-2 ring-offset-background ring-primary scale-110" : ""}`} style={{ background: c.c }} />
                            ))}
                        </>
                    )}
                    {tool === "none" && src && <span>اختار أداة من فوق، أو دوس «تمام» لو الصورة كويسة كده.</span>}
                </div>

                <div className="flex gap-2">
                    <Button onClick={finish} disabled={!src || busy} className="flex-1 h-11 font-bold">
                        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "تمام، ارفع الصورة"}
                    </Button>
                    <Button variant="outline" onClick={onClose} disabled={busy} className="h-11">
                        إلغاء
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    )
}
