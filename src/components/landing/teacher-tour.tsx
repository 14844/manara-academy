"use client"

import { useState } from "react"
import { Check, ClipboardCheck, FileText, MessageCircle, Phone, PlayCircle, RotateCcw } from "lucide-react"
import { cn } from "@/lib/utils"

/** Clickable tour of real teacher tasks. Names, grades and codes inside the drawings are examples. */
const TASKS: { id: string; title: string; text: string; view: React.ReactNode }[] = [
    { id: "course", title: "ترتّب كورسك", text: "وحدات، وجوه كل وحدة فيديوهات وملفات وواجبات وامتحانات. الطالب بيمشي عليها بالترتيب.", view: <CourseView /> },
    { id: "exam", title: "تلصق امتحان كامل", text: "انسخ أسئلتك زي ما هي، وحط * جنب الإجابة الصح. المنصة بتقسّمها لأسئلة جاهزة.", view: <PasteView /> },
    { id: "student", title: "تفتح ملف طالب", text: "تقدّمه ودرجاته ورقم ولي أمره في صفحة واحدة. ومنها تسمحله يعيد امتحان أو توقفه مؤقتاً.", view: <StudentView /> },
    { id: "requests", title: "ترد على طلابك", text: "دعم المنصة بيستقبل الشكاوى الأول، وبيوصلك بس اللي يخص شرحك، ومعاه المحادثة كلها.", view: <RequestView /> },
    { id: "coupon", title: "تعمل خصم", text: "كود بنسبة وعدد مرات استخدام على الكورس اللي تختاره. متاح في باقة المحترف والنخبة.", view: <CouponView /> },
]

export function TeacherTour() {
    const [id, setId] = useState(TASKS[0].id)
    const task = TASKS.find((t) => t.id === id)!
    return (
        <div className="grid gap-5 lg:grid-cols-[20rem_1fr] lg:gap-10">
            <div className="flex flex-wrap gap-2 lg:flex-col lg:flex-nowrap" role="group" aria-label="اختار حاجة تشوفها">
                {TASKS.map((t) => (
                    <button
                        key={t.id}
                        type="button"
                        aria-pressed={t.id === id}
                        onClick={() => setId(t.id)}
                        className={cn(
                            "min-h-11 rounded-2xl px-4 py-2.5 text-start font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground lg:px-5 lg:py-4 lg:text-xl",
                            t.id === id ? "bg-foreground text-background" : "bg-muted hover:bg-muted/70",
                        )}
                    >
                        {t.title}
                    </button>
                ))}
            </div>
            <div className="flex min-h-[29rem] flex-col rounded-3xl border bg-card p-5 sm:min-h-[26rem] sm:p-8" aria-live="polite">
                <p className="max-w-2xl text-lg leading-relaxed">{task.text}</p>
                <div key={id} className="my-auto pt-6 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300">{task.view}</div>
            </div>
        </div>
    )
}

const ROW = "flex items-center gap-3 rounded-2xl bg-muted/60 px-4 py-3"

function CourseView() {
    const lessons = [
        { Icon: PlayCircle, name: "قانون نيوتن الثاني", meta: "فيديو" },
        { Icon: FileText, name: "ملخص الوحدة", meta: "PDF" },
        { Icon: ClipboardCheck, name: "امتحان الوحدة", meta: "20 سؤال" },
    ]
    return (
        <div>
            <p className="mb-3 font-bold">الوحدة الأولى: القوة والحركة</p>
            <ul className="space-y-2">
                {lessons.map(({ Icon, name, meta }) => (
                    <li key={name} className={ROW}>
                        <Icon className="h-5 w-5 shrink-0" aria-hidden />
                        <span className="font-semibold">{name}</span>
                        <span className="ms-auto shrink-0 text-sm text-muted-foreground">{meta}</span>
                    </li>
                ))}
            </ul>
        </div>
    )
}

function PasteView() {
    return (
        <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl bg-muted/60 p-4 leading-loose">
                <p className="mb-1 text-sm text-muted-foreground">اللي بتلصقه</p>
                1- عاصمة مصر هي؟<br />أ) الإسكندرية<br />ب) القاهرة *<br />ج) أسوان
            </div>
            <div className="rounded-2xl border p-4">
                <p className="mb-2 text-sm text-muted-foreground">اللي الطالب بيشوفه</p>
                <p className="font-bold">عاصمة مصر هي؟</p>
                <ul className="mt-2 space-y-1.5 text-sm">
                    {["الإسكندرية", "القاهرة", "أسوان"].map((a) => (
                        <li key={a} className="flex items-center gap-2 rounded-xl border px-3 py-2"><span className="h-3.5 w-3.5 rounded-full border-2" /> {a}</li>
                    ))}
                </ul>
            </div>
        </div>
    )
}

function StudentView() {
    return (
        <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-lg font-bold">سارة، 3 ثانوي</p>
                <span className="flex items-center gap-2 text-sm text-muted-foreground"><Phone className="h-4 w-4" aria-hidden /> رقم ولي الأمر متسجل</span>
            </div>
            <div>
                <p className="mb-1.5 flex justify-between text-sm"><span>خلصت من الكورس</span><span className="font-bold tabular-nums">64%</span></p>
                <span className="block h-2.5 rounded-full bg-muted"><span className="block h-full w-[64%] rounded-full bg-foreground" /></span>
            </div>
            <div className={ROW}><span className="font-semibold">واجب الحركة</span><span className="ms-auto font-bold tabular-nums">9 من 10</span></div>
            <div className={cn(ROW, "flex-wrap")}>
                <span className="font-semibold">امتحان الوحدة</span><span className="ms-auto font-bold tabular-nums">11 من 20</span>
                <span className="flex w-full items-center justify-center gap-2 rounded-xl border bg-card px-3 py-2 text-sm font-semibold sm:w-auto"><RotateCcw className="h-4 w-4" aria-hidden /> اسمحله يعيد</span>
            </div>
        </div>
    )
}

function RequestView() {
    return (
        <div className="space-y-3">
            <p className="max-w-[85%] rounded-2xl bg-muted/60 px-4 py-3 leading-relaxed">يا مستر، ليه العجلة بتقل لما الكتلة تزيد؟</p>
            <p className="flex items-center justify-center gap-2 text-center text-sm text-muted-foreground"><MessageCircle className="h-4 w-4 shrink-0" aria-hidden /> الدعم حوّل المحادثة ليك</p>
            <p className="ms-auto max-w-[85%] rounded-2xl bg-foreground px-4 py-3 leading-relaxed text-background">علشان نفس القوة بتتوزع على كتلة أكبر. شوف الدقيقة 12 في الدرس التاني.</p>
        </div>
    )
}

function CouponView() {
    return (
        <div className="mx-auto max-w-md rounded-2xl border-2 border-dashed p-5 text-center">
            <p dir="ltr" className="text-3xl font-bold tracking-wide">START20</p>
            <p className="mt-1 text-lg">خصم 20% على كورس الفيزياء</p>
            <p className="mt-4 flex items-center justify-center gap-2 border-t pt-4 text-sm text-muted-foreground"><Check className="h-4 w-4" aria-hidden /> اتستخدم 18 مرة من 50</p>
        </div>
    )
}
