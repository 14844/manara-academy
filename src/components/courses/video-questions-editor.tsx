"use client"

import { useEffect, useRef, useState } from "react"
import { Plus, Trash2, Clock, Eye, EyeOff } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"

export type EditableVideoQuestion = { id: string; time: number; question: string; options: string[]; correct: number }

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`
const parse = (v: string) => {
    const p = v.trim().split(":").map(Number)
    if (p.some((n) => !Number.isFinite(n) || n < 0)) return null
    return p.length === 1 ? p[0] : p.length === 2 ? p[0] * 60 + p[1] : p[0] * 3600 + p[1] * 60 + p[2]
}
const ytId = (url: string) => url.match(/(?:youtu\.be\/|v\/|embed\/|watch\?v=|&v=|shorts\/)([^#&?]{11})/)?.[1] || null

/** Instructor editor for questions that pop up mid-video. The preview lets the teacher stop at the exact second. */
export function VideoQuestionsEditor({ value, onChange, videoUrl }: { value: EditableVideoQuestion[] | undefined; onChange: (v: EditableVideoQuestion[]) => void; videoUrl?: string }) {
    const list = value || []
    const [showPreview, setShowPreview] = useState(false)
    const ytBox = useRef<HTMLDivElement>(null)
    const ytPlayer = useRef<any>(null)
    const videoEl = useRef<HTMLVideoElement>(null)
    const yid = videoUrl ? ytId(videoUrl) : null
    const isDirect = !!videoUrl && !yid && /^https?:\/\//i.test(videoUrl) && !videoUrl.includes("drive.google.com")
    const canPreview = !!yid || isDirect

    useEffect(() => {
        if (!showPreview || !yid || !ytBox.current) return
        const w = window as any
        const make = () => {
            if (!ytBox.current) return
            ytPlayer.current = new w.YT.Player(ytBox.current, { videoId: yid, width: "100%", height: "100%", playerVars: { rel: 0, modestbranding: 1 } })
        }
        if (w.YT?.Player) make()
        else {
            if (!document.getElementById("yt-api-script")) {
                const s = document.createElement("script")
                s.id = "yt-api-script"
                s.src = "https://www.youtube.com/iframe_api"
                document.head.appendChild(s)
            }
            const i = setInterval(() => {
                if (w.YT?.Player) {
                    clearInterval(i)
                    make()
                }
            }, 300)
            return () => clearInterval(i)
        }
        return () => {
            try {
                ytPlayer.current?.destroy()
            } catch {}
            ytPlayer.current = null
        }
    }, [showPreview, yid])

    const nowSec = () => Math.floor(ytPlayer.current?.getCurrentTime?.() ?? videoEl.current?.currentTime ?? 0)

    const update = (i: number, patch: Partial<EditableVideoQuestion>) => onChange(list.map((q, j) => (j === i ? { ...q, ...patch } : q)))
    const add = (time = 0) => onChange([...list, { id: `vq${Date.now()}`, time, question: "", options: ["", ""], correct: 0 }].sort((a, b) => a.time - b.time))

    return (
        <div className="rounded-xl border-2 border-dashed border-primary/30 p-3 space-y-3 bg-primary/5">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                    <div className="text-xs font-black">❓ أسئلة تفاعلية جوه الفيديو ({list.length})</div>
                    <div className="text-[10px] text-muted-foreground">الفيديو بيقف عند وقت السؤال، والطالب مش هيكمل غير لما يحله صح. الإجابة الصح بتتحفظ على السيرفر بس.</div>
                </div>
                <div className="flex gap-2">
                    {canPreview && (
                        <Button type="button" size="sm" variant="outline" className="h-8 text-[11px] gap-1" onClick={() => setShowPreview(!showPreview)}>
                            {showPreview ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />} {showPreview ? "اقفل المعاينة" : "شغّل الفيديو وحدد المكان"}
                        </Button>
                    )}
                    <Button type="button" size="sm" className="h-8 text-[11px] gap-1" onClick={() => add(0)}>
                        <Plus className="h-3 w-3" /> سؤال
                    </Button>
                </div>
            </div>

            {showPreview && (
                <div className="space-y-2">
                    <div className="aspect-video bg-black rounded-lg overflow-hidden">
                        {yid ? <div ref={ytBox} className="w-full h-full" /> : <video ref={videoEl} src={videoUrl} controls className="w-full h-full" />}
                    </div>
                    <Button type="button" size="sm" className="w-full gap-2" onClick={() => add(nowSec())}>
                        <Clock className="h-4 w-4" /> ضيف سؤال عند اللحظة دي
                    </Button>
                </div>
            )}
            {!canPreview && videoUrl && <div className="text-[10px] text-muted-foreground">المعاينة مش متاحة لنوع الفيديو ده؛ اكتب الوقت بنفسك (دقيقة:ثانية).</div>}

            {list.map((q, i) => (
                <div key={q.id} className="rounded-lg border bg-background p-3 space-y-2">
                    <div className="flex items-center gap-2">
                        <Clock className="h-4 w-4 text-primary shrink-0" />
                        <Input
                            defaultValue={fmt(q.time)}
                            key={`${q.id}_${q.time}`}
                            onBlur={(e) => {
                                const t = parse(e.target.value)
                                if (t !== null) onChange(list.map((x, j) => (j === i ? { ...x, time: t } : x)).sort((a, b) => a.time - b.time))
                                else e.target.value = fmt(q.time)
                            }}
                            className="w-24 h-8 text-xs font-mono text-center"
                            dir="ltr"
                        />
                        {showPreview && (
                            <Button type="button" size="sm" variant="ghost" className="h-8 text-[10px]" onClick={() => update(i, { time: nowSec() })}>
                                خد الوقت الحالي
                            </Button>
                        )}
                        <div className="flex-1" />
                        <Button type="button" size="icon" variant="ghost" className="h-8 w-8 text-destructive" onClick={() => onChange(list.filter((_, j) => j !== i))}>
                            <Trash2 className="h-4 w-4" />
                        </Button>
                    </div>
                    <Textarea value={q.question} onChange={(e) => update(i, { question: e.target.value })} placeholder="نص السؤال" className="text-xs min-h-[50px]" />
                    <div className="space-y-1.5">
                        {q.options.map((o, k) => (
                            <div key={k} className="flex items-center gap-2">
                                <input type="radio" name={`correct_${q.id}`} checked={q.correct === k} onChange={() => update(i, { correct: k })} title="الإجابة الصح" className="accent-emerald-600 h-4 w-4" />
                                <Input
                                    value={o}
                                    onChange={(e) => update(i, { options: q.options.map((x, m) => (m === k ? e.target.value : x)) })}
                                    placeholder={`اختيار ${k + 1}`}
                                    className={`h-8 text-xs ${q.correct === k ? "border-emerald-500" : ""}`}
                                />
                                {q.options.length > 2 && (
                                    <Button
                                        type="button"
                                        size="icon"
                                        variant="ghost"
                                        className="h-8 w-8"
                                        onClick={() => update(i, { options: q.options.filter((_, m) => m !== k), correct: q.correct === k ? 0 : q.correct > k ? q.correct - 1 : q.correct })}
                                    >
                                        <Trash2 className="h-3 w-3" />
                                    </Button>
                                )}
                            </div>
                        ))}
                        {q.options.length < 6 && (
                            <Button type="button" size="sm" variant="ghost" className="h-7 text-[10px]" onClick={() => update(i, { options: [...q.options, ""] })}>
                                + اختيار
                            </Button>
                        )}
                        <div className="text-[10px] text-emerald-700">● الدايرة الخضرا = الإجابة الصح</div>
                    </div>
                </div>
            ))}
        </div>
    )
}
