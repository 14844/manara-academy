"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { Star, Loader2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog"
import { useInstructorPlan } from "@/components/plans/instructor-plan-context"
import { GuideFeatures, GuideIdea, GuideSteps } from "@/components/instructor/platform-guide"
import { HEARD_FROM, STUDENT_RANGES } from "@/lib/instructor-onboarding"
import { SOURCE_STYLE } from "@/components/brand-icons"

const post = (body: any) => fetch("/api/instructor/onboarding", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })

/**
 * Teacher dashboard pop-ups, at most one per load:
 *  1. welcome guide (once, after the account is activated) — also asks the 2 signup questions if missing
 *  2. the 2 questions alone (older accounts)
 *  3. rating, from the 3rd visit; "later" pushes it out further every time, never forced
 */
export function OnboardingGate() {
    const [mode, setMode] = useState<null | "tour" | "info" | "rating">(null)
    // the plans welcome comes first; never two dialogs on top of each other
    const { plan, isLoading } = useInstructorPlan()
    const free = !isLoading && plan?.introSeen !== false
    const [needsInfo, setNeedsInfo] = useState(false)
    const [step, setStep] = useState(0)
    const [range, setRange] = useState("")
    const [source, setSource] = useState("")
    const [stars, setStars] = useState(0)
    const [hover, setHover] = useState(0)
    const [text, setText] = useState("")
    const [busy, setBusy] = useState(false)

    useEffect(() => {
        if (sessionStorage.getItem("manara_onb_checked")) return
        sessionStorage.setItem("manara_onb_checked", "1")
        fetch("/api/instructor/onboarding", { cache: "no-store" })
            .then((r) => (r.ok ? r.json() : null))
            .then((d) => {
                if (!d) return
                setNeedsInfo(!!d.needsInfo)
                setMode(d.showTour ? "tour" : d.needsInfo ? "info" : d.askRating ? "rating" : null)
            })
            .catch(() => {})
    }, [])

    const saveInfo = async () => {
        if (!needsInfo) return true
        if (!range || !source) {
            toast.error("اختار عدد طلابك وعرفتنا منين")
            return false
        }
        const r = await post({ action: "info", studentsRange: range, heardFrom: source })
        return r.ok
    }

    const finishTour = async () => {
        setBusy(true)
        if (await saveInfo()) {
            await post({ action: "tour_seen" })
            setMode(null)
        }
        setBusy(false)
    }

    const closeTour = () => {
        post({ action: "tour_seen" }).catch(() => {})
        setMode(null)
    }

    const ratingLater = () => {
        post({ action: "rating_later" }).catch(() => {})
        setMode(null)
    }

    const sendRating = async () => {
        if (!stars) return
        setBusy(true)
        const r = await post({ action: "rating", stars, text })
        setBusy(false)
        if (r.ok) {
            toast.success("شكراً جداً على رأيك 🙏")
            setMode(null)
        } else toast.error("حصل خطأ، جرّب تاني")
    }

    const questions = (
        <div className="space-y-4">
            <div className="space-y-2">
                <div className="text-sm font-bold">بتدرّس لكام طالب حالياً تقريباً؟</div>
                <div className="flex flex-wrap gap-1.5">
                    {STUDENT_RANGES.map((r) => (
                        <button key={r.id} type="button" onClick={() => setRange(r.id)} className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${range === r.id ? "bg-primary text-primary-foreground" : "bg-muted/70 hover:bg-muted"}`}>
                            {r.label}
                        </button>
                    ))}
                </div>
            </div>
            <div className="space-y-2">
                <div className="text-sm font-bold">حضرتك عرفتنا منين؟</div>
                <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
                    {HEARD_FROM.map((s) => {
                        const st = SOURCE_STYLE[s.id]
                        return (
                            <button key={s.id} type="button" onClick={() => setSource(s.id)} className={`flex flex-col items-center gap-1 rounded-xl p-2 text-[11px] font-bold transition ${source === s.id ? "bg-primary/10 ring-2 ring-primary" : "bg-muted/40 hover:bg-muted"}`}>
                                <span className={`h-8 w-8 rounded-lg flex items-center justify-center ${st.tint}`}>
                                    <st.Icon className="h-4 w-4" />
                                </span>
                                {s.label}
                            </button>
                        )
                    })}
                </div>
            </div>
        </div>
    )

    const tourSteps = [
        { title: "أهلاً بيك في المنارة 👋", body: <GuideIdea /> },
        { title: "أدواتك على المنصة", body: <GuideFeatures compact /> },
        {
            title: "تبدأ إزاي؟",
            body: (
                <div className="space-y-5">
                    <GuideSteps />
                    {needsInfo && (
                        <div className="rounded-2xl border p-4 space-y-3">
                            <div className="text-xs text-muted-foreground font-bold">سؤالين سريعين يساعدونا نخدمك أحسن</div>
                            {questions}
                        </div>
                    )}
                </div>
            ),
        },
    ]

    return (
        <>
            <Dialog open={free && mode === "tour"} onOpenChange={(o) => !o && closeTour()}>
                <DialogContent className="font-arabic sm:max-w-3xl w-[calc(100%-1.5rem)] max-h-[90vh] overflow-y-auto" dir="rtl">
                    <DialogHeader>
                        <DialogTitle className="text-xl">{tourSteps[step].title}</DialogTitle>
                        <DialogDescription>
                            خطوة {step + 1} من {tourSteps.length} • الدليل ده موجود دايماً في <Link href="/instructor/guide" className="text-primary font-bold" onClick={closeTour}>دليل المنصة</Link>
                        </DialogDescription>
                    </DialogHeader>
                    <div className="py-1">{tourSteps[step].body}</div>
                    <div className="flex justify-center gap-1.5">
                        {tourSteps.map((_, i) => (
                            <span key={i} className={`h-1.5 rounded-full transition-all ${i === step ? "w-6 bg-primary" : "w-1.5 bg-muted-foreground/30"}`} />
                        ))}
                    </div>
                    <DialogFooter className="gap-2 sm:justify-between">
                        {step < tourSteps.length - 1 ? (
                            <Button onClick={() => setStep(step + 1)}>التالي</Button>
                        ) : (
                            <Button onClick={finishTour} disabled={busy}>
                                {busy && <Loader2 className="h-4 w-4 animate-spin ml-1" />}
                                يلا نبدأ
                            </Button>
                        )}
                        {step > 0 && (
                            <Button variant="ghost" onClick={() => setStep(step - 1)}>
                                السابق
                            </Button>
                        )}
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={free && mode === "info"} onOpenChange={(o) => !o && setMode(null)}>
                <DialogContent className="font-arabic sm:max-w-xl" dir="rtl">
                    <DialogHeader>
                        <DialogTitle>سؤالين سريعين 🙏</DialogTitle>
                        <DialogDescription>بيساعدونا نفهم المدرسين اللي معانا ونطوّر المنصة ليهم.</DialogDescription>
                    </DialogHeader>
                    {questions}
                    <DialogFooter className="gap-2">
                        <Button
                            disabled={busy || !range || !source}
                            onClick={async () => {
                                setBusy(true)
                                if (await saveInfo()) setMode(null)
                                setBusy(false)
                            }}
                        >
                            حفظ
                        </Button>
                        <Button variant="ghost" onClick={() => setMode(null)}>
                            بعدين
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={free && mode === "rating"} onOpenChange={(o) => !o && ratingLater()}>
                <DialogContent className="font-arabic sm:max-w-md" dir="rtl">
                    <DialogHeader>
                        <DialogTitle>رأيك يهمنا</DialogTitle>
                        <DialogDescription>إيه رأيك في المنصة لحد دلوقتي؟ لو مش فاضي دلوقتي مفيش مشكلة خالص.</DialogDescription>
                    </DialogHeader>
                    <div className="flex justify-center gap-1.5 py-2" dir="ltr" onMouseLeave={() => setHover(0)}>
                        {[1, 2, 3, 4, 5].map((n) => (
                            <button key={n} type="button" onClick={() => setStars(n)} onMouseEnter={() => setHover(n)} aria-label={`${n} نجوم`}>
                                <Star className={`h-9 w-9 transition ${(hover || stars) >= n ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40"}`} />
                            </button>
                        ))}
                    </div>
                    {stars > 0 && (
                        <Textarea
                            value={text}
                            onChange={(e) => setText(e.target.value)}
                            maxLength={1000}
                            placeholder={stars >= 4 ? "إيه أكتر حاجة عجبتك؟ (اختياري)" : "إيه اللي ممكن نحسّنه؟ (اختياري)"}
                        />
                    )}
                    <DialogFooter className="gap-2">
                        <Button onClick={sendRating} disabled={busy || !stars}>
                            ابعت التقييم
                        </Button>
                        <Button variant="ghost" onClick={ratingLater}>
                            بعدين
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    )
}
