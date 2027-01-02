"use client"

import { useState } from "react"
import { X, ZoomIn, ZoomOut } from "lucide-react"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { MathText } from "./math-text"
import { richFilled } from "@/lib/rich-text"

export const answerImageUrl = (path: string) => `/api/courses/exams/answer-image?path=${encodeURIComponent(path)}`

/** A student's essay answer as the teacher / the student see it: text, equations and photos. */
export function AnswerView({ text, images, empty = "لم يقم الطالب بالإجابة", className = "" }: { text?: unknown; images?: string[] | null; empty?: string; className?: string }) {
    const s = typeof text === "string" ? text : ""
    const pics = Array.isArray(images) ? images.filter((p) => typeof p === "string") : []
    if (!richFilled(s) && !pics.length) return <span className="text-red-400 italic">{empty}</span>
    return (
        <div className={`space-y-3 ${className}`}>
            {richFilled(s) && <MathText text={s} className="text-sm leading-loose" />}
            {pics.length > 0 && <PhotoStrip paths={pics} />}
        </div>
    )
}

export function PhotoStrip({ paths, onRemove }: { paths: string[]; onRemove?: (p: string) => void }) {
    const [open, setOpen] = useState<string | null>(null)
    const [zoom, setZoom] = useState(1)
    return (
        <>
            <div className="flex flex-wrap gap-2">
                {paths.map((p, i) => (
                    <div key={p} className="relative">
                        <button type="button" onClick={() => (setOpen(p), setZoom(1))} className="block h-24 w-24 sm:h-28 sm:w-28 rounded-xl overflow-hidden border bg-muted hover:ring-2 hover:ring-primary/40 transition" title="اضغط للتكبير">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={answerImageUrl(p)} alt={`صورة ${i + 1}`} className="h-full w-full object-cover" loading="lazy" />
                        </button>
                        {onRemove && (
                            <button type="button" onClick={() => onRemove(p)} className="absolute -top-2 -left-2 h-7 w-7 rounded-full bg-background border shadow-sm text-rose-600 flex items-center justify-center hover:bg-rose-50" title="شيل الصورة">
                                <X className="h-4 w-4" />
                            </button>
                        )}
                    </div>
                ))}
            </div>
            <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
                <DialogContent className="sm:max-w-4xl w-[calc(100%-1rem)] p-2 sm:p-3 gap-2" dir="rtl">
                    <DialogTitle className="sr-only">صورة الإجابة</DialogTitle>
                    <div className="max-h-[78vh] overflow-auto rounded-lg bg-muted">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {open && <img src={answerImageUrl(open)} alt="" style={{ width: `${zoom * 100}%`, maxWidth: "none" }} className="mx-auto block" />}
                    </div>
                    <div className="flex items-center justify-center gap-2">
                        <button type="button" onClick={() => setZoom((z) => Math.max(1, z - 0.5))} className="h-9 w-9 rounded-lg bg-muted flex items-center justify-center" title="صغّر">
                            <ZoomOut className="h-4 w-4" />
                        </button>
                        <span className="text-xs font-bold w-12 text-center">{Math.round(zoom * 100)}%</span>
                        <button type="button" onClick={() => setZoom((z) => Math.min(4, z + 0.5))} className="h-9 w-9 rounded-lg bg-muted flex items-center justify-center" title="كبّر">
                            <ZoomIn className="h-4 w-4" />
                        </button>
                    </div>
                </DialogContent>
            </Dialog>
        </>
    )
}
