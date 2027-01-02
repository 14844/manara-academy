"use client"

import { MathText } from "@/components/math/math-text"
import { AnswerView } from "@/components/math/answer-view"
import { useState, useEffect, useCallback } from "react"
import { Timer, AlertCircle, CheckCircle2, XCircle, Trophy, Loader2, ArrowLeft, ArrowRight, HelpCircle, FileText } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from "@/components/ui/card"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Label } from "@/components/ui/label"
import { Progress } from "@/components/ui/progress"
import { Badge } from "@/components/ui/badge"
import { toast } from "sonner"
import { ExamRunner, type FinishInfo } from "./exam-runner"

import { Textarea } from "@/components/ui/textarea"

interface Question {
    id: string
    text: string
    imageUrl?: string
    image_url?: string // Fallback for naming inconsistencies
    options: string[]
    correctAnswer: number
    points?: number
    type?: 'mcq' | 'essay'
}

interface InternalExamProps {
    courseId: string
    lessonId: string
    examData: {
        title: string
        description: string
        duration: string // in minutes
        questionCount: number
    }
    onComplete: (score: number) => void
    type?: 'exam' | 'assignment'
    initialSubmission?: any
}

export function InternalExam({ courseId, lessonId, examData, onComplete, type = 'exam', initialSubmission: propSubmission }: InternalExamProps) {
    // The server is the source of truth for "did this student already submit": the page's own list is only a fast path.
    const [serverSub, setServerSub] = useState<any>(null)
    const [checked, setChecked] = useState(!!propSubmission)
    useEffect(() => {
        if (propSubmission) {
            setChecked(true)
            return
        }
        let alive = true
        setChecked(false)
        fetch("/api/courses/exams/attempt", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "result", courseId, lessonId }) })
            .then((r) => r.json())
            .then((d) => alive && d?.submission && setServerSub(d.submission))
            .catch(() => {})
            .finally(() => alive && setChecked(true))
        return () => {
            alive = false
        }
    }, [propSubmission, courseId, lessonId])
    const initialSubmission = propSubmission || serverSub
    const [answers, setAnswers] = useState<Record<string, any>>(initialSubmission?.answers || {})
    const [isFinished, setIsFinished] = useState(!!initialSubmission)
    const [score, setScore] = useState(initialSubmission?.score || 0)
    const [showReview, setShowReview] = useState(!!initialSubmission)
    const [resultsFilter, setResultsFilter] = useState<'all' | 'correct' | 'wrong' | 'skipped'>('all')

    useEffect(() => {
        if (initialSubmission) {
            setScore(initialSubmission.score || 0)
            setIsFinished(true)
            setShowReview(true)
            setAnswers(initialSubmission.answers || {})
        }
        // keyed by the submission id: a live refresh of the same submission must not interrupt a retake in progress
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [initialSubmission?.id])

    // A teacher-granted retake waiting to be used (asked from the server, never trusted from the client)
    const [retake, setRetake] = useState<{ attempt: number; by: string; reason: string } | null>(null)
    // correct answers are kept off the client during the exam; the server sends them only after submission
    const [key, setKey] = useState<Record<string, number> | null>(null)
    const [questions, setQuestions] = useState<Question[] | null>(null)
    const [needs, setNeeds] = useState(false)
    useEffect(() => {
        if (!isFinished) return
        let alive = true
        const call = (action: string) =>
            fetch("/api/courses/exams/attempt", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, courseId, lessonId }) }).then((r) => r.json())
        call("peek")
            .then((d) => {
                // the page was reloaded in the middle of a retake: back to it, not to the old result
                if (alive && d?.inProgress) {
                    setIsFinished(false)
                    setShowReview(false)
                    setAnswers({})
                    return
                }
                const a = d?.attempts
                if (alive) setRetake(a?.canStart && a?.grant ? { attempt: a.used + 1, by: a.grant.by_name, reason: a.grant.reason } : null)
            })
            .catch(() => {})
        call("review")
            .then((d) => {
                if (!alive || !d?.correct) return
                setKey(d.correct)
                setQuestions(d.questions || [])
            })
            .catch(() => {})
        return () => {
            alive = false
        }
    }, [isFinished, courseId, lessonId, initialSubmission])
    const correctOf = (q: Question): number | undefined => (key && key[q.id] !== undefined ? Number(key[q.id]) : q.correctAnswer)

    const handleFinished = useCallback((info: FinishInfo) => {
        setAnswers(info.answers)
        setScore(info.score)
        setNeeds(info.needs_grading)
        setIsFinished(true)
        setShowReview(true)
        setRetake(null)
        if (info.maxed) toast.error("مفيش محاولات متاحة للامتحان ده")
        else if (info.needs_grading) toast.success("تم تسليم إجاباتك! بانتظار تصحيح المدرس للأسئلة المقالية.")
        else toast.success(`تم تسليم الاختبار! درجتك: ${info.score}%`)
        onComplete(info.score)
    }, [onComplete])
    if (!examData.questionCount && !isFinished) {
        return (
            <div className="flex flex-col items-center justify-center p-12 text-center bg-muted/20 rounded-xl border-2 border-dashed">
                <AlertCircle className="h-10 w-10 text-muted-foreground mb-4" />
                <h3 className="text-xl font-bold">لا توجد أسئلة مضافة</h3>
                <p className="text-sm text-muted-foreground mt-2">يرجى مراجعة المدرس لإضافة محتوى الاختبار.</p>
            </div>
        )
    }

    if (isFinished) {
        const needsGrading = initialSubmission?.needs_grading ?? needs;

        // Calculate Stats
        const stats = (questions || []).reduce((acc, q) => {
            const answer = answers[q.id];
            const isEssay = q.type === 'essay';
            const isCorrect = isEssay && !needsGrading ? ((initialSubmission?.grading_details?.[q.id] || 0) > 0) : (answer === correctOf(q));
            
            acc.total++;
            if (answer === undefined || (isEssay && !answer)) {
                acc.skipped++;
            } else if (isCorrect) {
                acc.correct++;
            } else if (!isEssay || !needsGrading) {
                acc.wrong++;
            }
            return acc;
        }, { total: 0, correct: 0, wrong: 0, skipped: 0 });

        return (
            <div className="animate-in fade-in zoom-in duration-500">
                <Card className="max-w-xl mx-auto border-2 border-primary/20 shadow-2xl">
                    <CardHeader className="text-center pb-2">
                        <div className="flex justify-center mb-4">
                            <div className="h-20 w-20 rounded-full bg-primary/10 flex items-center justify-center text-primary">
                                <Trophy className="h-10 w-10" />
                            </div>
                        </div>
                        <CardTitle className="text-3xl font-bold">
                            {needsGrading ? "تم التسليم" : "ملخص النتيجة"}
                        </CardTitle>
                        <CardDescription>
                            {needsGrading
                                ? "تم استلام إجاباتك بنجاح، سيقوم المدرس بتصحيحها قريباً"
                                : "الامتحان اتسلّم واتصحح"}
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-6 pt-0">
                        {retake && (
                            <div className="rounded-2xl bg-violet-500/10 p-4 space-y-3 text-center" dir="rtl">
                                <p className="font-black text-violet-700 dark:text-violet-300">المستر {retake.by} سمحلك تعيد الامتحان</p>
                                {retake.reason && <p className="text-xs text-muted-foreground">السبب: {retake.reason}</p>}
                                <p className="text-xs text-muted-foreground">نتيجتك اللي فاتت ({score}%) هتفضل محفوظة، والمحاولة الجديدة هتتسجل جنبها.</p>
                                <Button
                                    className="w-full"
                                    onClick={() => {
                                        setIsFinished(false)
                                        setShowReview(false)
                                        setAnswers({})
                                    }}
                                >
                                    ابدأ المحاولة رقم {retake.attempt}
                                </Button>
                            </div>
                        )}
                        {needsGrading ? (
                            <div className="p-6 bg-blue-50 border border-blue-100 rounded-2xl text-center space-y-3">
                                <HelpCircle className="h-10 w-10 text-blue-500 mx-auto" />
                                <p className="font-bold text-blue-800">جاري انتظار التصحيح اليدوي</p>
                                <div className="space-y-1">
                                    <p className="text-sm text-blue-600 font-bold">نسبة نجاحك الحالية: {score}%</p>
                                    <p className="text-[10px] text-blue-500">هذه هي نتيجتك من الأسئلة الاختيارية فقط. تم رصد نقاطك الحالية من إجمالي نقاط الاختبار، وستتغير النتيجة فور قيام المدرس بتصحيح إجاباتك المقالية.</p>
                                </div>
                            </div>
                        ) : retake ? null : !questions ? (
                            <div className="space-y-3 py-4 text-center">
                                <p className="text-3xl font-black text-primary">{score}%</p>
                                <Loader2 className="mx-auto h-6 w-6 animate-spin text-primary" />
                            </div>
                        ) : (
                            <>
                                <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                                    <button 
                                        onClick={() => setResultsFilter('all')}
                                        className={`p-3 rounded-2xl border-2 transition-all flex flex-col items-center gap-1 ${resultsFilter === 'all' ? 'border-primary bg-primary/5 shadow-sm' : 'border-transparent bg-muted/30 hover:bg-muted/50'}`}
                                    >
                                        <FileText className="h-4 w-4 text-primary" />
                                        <span className="text-[10px] font-bold">الكل</span>
                                        <span className="text-xl font-black">{stats.total}</span>
                                    </button>
                                    <button 
                                        onClick={() => setResultsFilter('correct')}
                                        className={`p-3 rounded-2xl border-2 transition-all flex flex-col items-center gap-1 ${resultsFilter === 'correct' ? 'border-green-500 bg-green-50 shadow-sm' : 'border-transparent bg-muted/30 hover:bg-muted/50'}`}
                                    >
                                        <CheckCircle2 className="h-4 w-4 text-green-600" />
                                        <span className="text-[10px] font-bold">صحيح</span>
                                        <span className="text-xl font-black text-green-700">{stats.correct}</span>
                                    </button>
                                    <button 
                                        onClick={() => setResultsFilter('wrong')}
                                        className={`p-3 rounded-2xl border-2 transition-all flex flex-col items-center gap-1 ${resultsFilter === 'wrong' ? 'border-red-500 bg-red-50 shadow-sm' : 'border-transparent bg-muted/30 hover:bg-muted/50'}`}
                                    >
                                        <XCircle className="h-4 w-4 text-red-600" />
                                        <span className="text-[10px] font-bold">خطأ</span>
                                        <span className="text-xl font-black text-red-700">{stats.wrong}</span>
                                    </button>
                                    <button 
                                        onClick={() => setResultsFilter('skipped')}
                                        className={`p-3 rounded-2xl border-2 transition-all flex flex-col items-center gap-1 ${resultsFilter === 'skipped' ? 'border-orange-500 bg-orange-50 shadow-sm' : 'border-transparent bg-muted/30 hover:bg-muted/50'}`}
                                    >
                                        <HelpCircle className="h-4 w-4 text-orange-600" />
                                        <span className="text-[10px] font-bold">تخطيت</span>
                                        <span className="text-xl font-black text-orange-700">{stats.skipped}</span>
                                    </button>
                                    <div className="p-3 rounded-2xl border-2 border-primary/20 bg-primary/10 shadow-sm flex flex-col items-center gap-1 col-span-2 md:col-span-1">
                                        <Trophy className="h-4 w-4 text-orange-500" />
                                        <span className="text-[10px] font-bold">النسبة</span>
                                        <span className="text-xl font-black text-primary">{score}%</span>
                                    </div>
                                </div>

                                <div className="space-y-2 pt-2 text-center text-[10px] text-muted-foreground font-bold italic">
                                    <p>اضغط على الكروت بالأعلى لفلترة مراجعة الأسئلة بالأسفل 👆</p>
                                </div>

                                {needsGrading && (
                                    <div className="p-4 bg-blue-50 border border-blue-200 rounded-2xl flex items-start gap-3 animate-pulse">
                                        <div className="h-8 w-8 rounded-full bg-blue-100 flex items-center justify-center shrink-0">
                                            <AlertCircle className="h-5 w-5 text-blue-600" />
                                        </div>
                                        <div className="space-y-1">
                                            <p className="text-sm font-bold text-blue-900">ملاحظة: هذه درجة أولية</p>
                                            <p className="text-[10px] text-blue-700 leading-relaxed font-bold">
                                                الدرجة المعروضة حالياً تشمل الأسئلة الاختيارية فقط. ستتغير هذه النسبة وتزداد فور قيام المدرس بتصحيح إجاباتك المقالية يدوياً.
                                            </p>
                                        </div>
                                    </div>
                                )}
                            </>
                        )}
                    </CardContent>
                    <CardFooter className="flex flex-col gap-3 border-t pt-6 bg-muted/10">
                        {!needsGrading && !retake && (
                            <Button className="w-full gap-2" variant="outline" onClick={() => setShowReview(!showReview)}>
                                <HelpCircle className="h-4 w-4" />
                                {showReview ? "إخفاء المراجعة" : "راجع إجاباتك والتعليقات"}
                            </Button>
                        )}
                        {!retake && (
                            <button
                                type="button"
                                onClick={() => window.dispatchEvent(new CustomEvent("manara:support", { detail: { category: "exam" } }))}
                                className="text-xs font-bold text-muted-foreground hover:text-primary transition"
                            >
                                حصل ظرف أثناء الامتحان؟ كلّم الدعم واطلب إعادة
                            </button>
                        )}
                    </CardFooter>
                </Card>

                {(showReview && !needsGrading && !retake && questions) && (
                    <div className="mt-8 space-y-6 animate-in slide-in-from-bottom-4 duration-500 pb-12">
                        <h3 className="text-xl font-bold flex items-center gap-2 px-2">
                            <span className="h-8 w-1 bg-primary rounded-full" />
                            تفاصيل الإجابات والمراجعة
                        </h3>
                        {questions.map((q, qIdx) => {
                            const studentAnswer = answers[q.id]
                            const isEssay = q.type === 'essay'
                            const isCorrect = isEssay && !needsGrading ? ((initialSubmission?.grading_details?.[q.id] || 0) > 0) : (studentAnswer === correctOf(q))
                            const earnedPoints = isEssay ? (initialSubmission?.grading_details?.[q.id] || 0) : (isCorrect ? (q.points || 1) : 0)
                            const isSkipped = studentAnswer === undefined || (isEssay && !studentAnswer && !initialSubmission?.answer_images?.[q.id]?.length);

                            // Filtering Logic
                            if (resultsFilter === 'correct' && !isCorrect) return null;
                            if (resultsFilter === 'wrong' && (isCorrect || isSkipped)) return null;
                            if (resultsFilter === 'skipped' && !isSkipped) return null;
                            if (resultsFilter === 'wrong' && isEssay && needsGrading) return null; // Can't mark essay as wrong until graded

                            return (
                                <Card key={q.id} className={`overflow-hidden border-2 ${isCorrect ? 'border-green-100' : 'border-red-100'}`}>
                                    <CardHeader className="pb-3 bg-muted/30">
                                        <div className="flex items-start justify-between gap-4">
                                            <div className="space-y-1">
                                                <Badge variant="outline" className="mb-2">السؤال {qIdx + 1} ({isEssay ? 'سؤال مقالي' : 'اختيار من متعدد'})</Badge>
                                                <h4 className="font-bold text-lg leading-relaxed"><MathText text={q.text} /></h4>
                                                <p className="text-xs font-bold text-muted-foreground">الدرجة: {earnedPoints} من {q.points || 1}</p>
                                            </div>
                                            {isCorrect ? (
                                                <div className="shrink-0 h-10 w-10 rounded-full bg-green-100 text-green-600 flex items-center justify-center">
                                                    <CheckCircle2 className="h-6 w-6" />
                                                </div>
                                            ) : (
                                                <div className="shrink-0 h-10 w-10 rounded-full bg-red-100 text-red-600 flex items-center justify-center">
                                                    <XCircle className="h-6 w-6" />
                                                </div>
                                            )}
                                        </div>
                                        {(q.imageUrl || q.image_url) && (
                                            <div className="mt-4 border rounded-lg overflow-hidden max-w-md bg-white">
                                                <img src={`/api/storage/sign?url=${encodeURIComponent(q.imageUrl || q.image_url || "")}&courseId=${encodeURIComponent(courseId)}`} alt="Question" className="w-full h-auto" />
                                            </div>
                                        )}
                                    </CardHeader>
                                    <CardContent className="pt-4 space-y-3">
                                        {isEssay ? (
                                            <div className="space-y-2">
                                                <p className="text-xs font-bold text-muted-foreground">إجابتك:</p>
                                                <div className="p-4 bg-muted/30 rounded-lg border text-sm">
                                                    <AnswerView text={studentAnswer} images={initialSubmission?.answer_images?.[q.id]} empty="لا توجد إجابة" />
                                                </div>
                                                {!needsGrading && (
                                                    <div className="rounded-xl bg-primary/10 p-3 space-y-1">
                                                        <p className="text-xs font-black text-primary">
                                                            ملاحظة {initialSubmission?.graded_by_name ? `المستر ${initialSubmission.graded_by_name}` : "المدرس"}
                                                        </p>
                                                        <p className="text-sm whitespace-pre-wrap leading-relaxed">
                                                            {initialSubmission?.grading_notes?.[q.id] || "اتصحح من غير ملاحظات."}
                                                        </p>
                                                    </div>
                                                )}
                                            </div>
                                        ) : (
                                            q.options.map((option, oIdx) => {
                                                const isSelected = studentAnswer === oIdx
                                                const isCorrectOption = correctOf(q) === oIdx

                                                let bgColor = "bg-muted/50"
                                                let borderColor = "border-transparent"
                                                let textColor = "text-foreground"

                                                if (isCorrectOption) {
                                                    bgColor = "bg-emerald-500/15"
                                                    borderColor = "border-emerald-500/60"
                                                    textColor = "text-emerald-700 dark:text-emerald-300 font-bold"
                                                } else if (isSelected && !isCorrect) {
                                                    bgColor = "bg-rose-500/15"
                                                    borderColor = "border-rose-500/60"
                                                    textColor = "text-rose-700 dark:text-rose-300 font-bold"
                                                }

                                                return (
                                                    <div
                                                        key={oIdx}
                                                        className={`p-4 rounded-xl border-2 transition-all flex items-center gap-3 ${bgColor} ${borderColor} ${textColor}`}
                                                    >
                                                        <div className={`h-6 w-6 rounded-full border-2 flex items-center justify-center text-xs ${isCorrectOption ? 'border-green-500 bg-green-500 text-white' : isSelected ? 'border-red-500 bg-red-500 text-white' : 'border-muted-foreground/30'}`}>
                                                            {oIdx + 1}
                                                        </div>
                                                        <span className="flex-1"><MathText text={option} /></span>
                                                        {isCorrectOption && (
                                                            <span className="flex items-center gap-1 text-[11px] font-black shrink-0">
                                                                <CheckCircle2 className="h-4 w-4" /> {isSelected ? "إجابتك صح" : "الإجابة الصح"}
                                                            </span>
                                                        )}
                                                        {isSelected && !isCorrect && (
                                                            <span className="flex items-center gap-1 text-[11px] font-black shrink-0">
                                                                <XCircle className="h-4 w-4" /> إجابتك
                                                            </span>
                                                        )}
                                                    </div>
                                                )
                                            })
                                        )}
                                        {!isEssay && !isCorrect && studentAnswer === undefined && (
                                            <p className="text-xs text-red-500 italic mt-2">عذراً، لم تقم بالإجابة على هذا السؤال.</p>
                                        )}
                                    </CardContent>
                                </Card>
                            )
                        })}
                    </div>
                )}
            </div>
        )
    }


    if (!checked) {
        return (
            <div className="flex justify-center p-16">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
        )
    }

    return (
        <ExamRunner
            courseId={courseId}
            lessonId={lessonId}
            title={examData.title}
            description={examData.description}
            duration={examData.duration}
            questionCount={examData.questionCount}
            type={type}
            onFinished={handleFinished}
        />
    )
}