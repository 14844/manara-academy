"use client"
import { MathText } from "@/components/math/math-text"
import { AnswerView } from "@/components/math/answer-view"
import { PasteFlag } from "@/components/courses/paste-flag"
import Link from "next/link"

import { useState, useEffect } from "react"
import { useParams, useRouter } from "next/navigation"
import { auth, db } from "@/lib/firebase/config"
import { collection, query, where, getDocs, doc, getDoc, deleteDoc, updateDoc, Timestamp } from "firebase/firestore"
import { onAuthStateChanged } from "firebase/auth"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import {
    Users,
    Mail,
    Phone,
    GraduationCap,
    Loader2,
    TrendingUp,
    CheckCircle2,
    FileText,
    ArrowRight,
    Calendar,
    Award,
    Activity,
    UserMinus,
    MessageSquare,
    CheckCircle,
    PauseCircle,
    PlayCircle
} from "lucide-react"
import { toast } from "sonner"
import { Progress } from "@/components/ui/progress"
import { Badge } from "@/components/ui/badge"
import {
    Sheet,
    SheetContent,
    SheetHeader,
    SheetTitle,
    SheetDescription,
    SheetFooter,
} from "@/components/ui/sheet"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { AnalyticsSkeleton } from "@/components/skeletons"
import { dateMs, formatDateTime } from "@/lib/utils"
import { averageProgress, courseProgress } from "@/lib/course-progress"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog"

export default function StudentProfilePage() {
    const { studentId } = useParams()
    const router = useRouter()
    const [isLoading, setIsLoading] = useState(true)
    const [isActionLoading, setIsActionLoading] = useState(false)
    const [instructor, setInstructor] = useState<any>(null)
    const [studentProfile, setStudentProfile] = useState<any>(null)
    const [enrollments, setEnrollments] = useState<any[]>([])
    const [submissions, setSubmissions] = useState<any[]>([])
    const [instructorCourses, setInstructorCourses] = useState<Map<string, any>>(new Map())
    const [selectedSubmission, setSelectedSubmission] = useState<any>(null)
    const [isGradingSheetOpen, setIsGradingSheetOpen] = useState(false)
    const [currentExamData, setCurrentExamData] = useState<any>(null)
    const [gradingScores, setGradingScores] = useState<Record<string, number>>({})
    const [gradingNotes, setGradingNotes] = useState<Record<string, string>>({})
    const [isSubmittingGrade, setIsSubmittingGrade] = useState(false)
    const [holdOpen, setHoldOpen] = useState(false)
    const [retakeFor, setRetakeFor] = useState<any | null>(null)
    const [retakeReason, setRetakeReason] = useState("")
    const [retakeBusy, setRetakeBusy] = useState(false)
    const [holdReason, setHoldReason] = useState<"homework" | "absence" | "other">("homework")
    const [holdText, setHoldText] = useState("")
    // support requests about this student + every retake granted (by me, platform support or admin)
    const [studentLog, setStudentLog] = useState<{ requests: any[]; retakes: any[] } | null>(null)
    useEffect(() => {
        if (!studentId) return
        fetch(`/api/instructor/requests?student=${encodeURIComponent(String(studentId))}`, { cache: "no-store" })
            .then((r) => (r.ok ? r.json() : null))
            .then((d) => d && setStudentLog({ requests: d.requests || [], retakes: d.retakes || [] }))
            .catch(() => {})
    }, [studentId])

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, (user) => {
            if (user) {
                setInstructor(user)
                fetchStudentData(user.uid)
            } else {
                router.push("/login")
            }
        })
        return () => unsubscribe()
    }, [studentId])

    const openGradingSheet = async (sub: any) => {
        setSelectedSubmission(sub)
        setIsGradingSheetOpen(true)
        setGradingScores({})
        setGradingNotes({})
        setCurrentExamData(null) // never show the previous exam
        let found = false

        // Fetch original exam/lesson data to get the questions
        try {
            const courseRef = doc(db, "courses", sub.course_id)
            const courseSnap = await getDoc(courseRef)
            if (courseSnap.exists()) {
                const courseData = courseSnap.data()
                const lesson = courseData.modules?.flatMap((m: any) => m.lessons).find((l: any) => String(l.id) === String(sub.lesson_id))
                if (lesson && lesson.questions) {
                    setCurrentExamData(lesson)
                    found = true

                    // Initialize scores for essay questions
                    const initialScores: Record<string, number> = {}
                    lesson.questions?.forEach((q: any) => {
                        if (q.type === 'essay') {
                            initialScores[q.id] = sub.grading_details?.[q.id] || 0
                        }
                    })
                    setGradingScores(initialScores)
                    setGradingNotes({ ...(sub.grading_notes || {}) })
                }
            }
            if (!found) toast.error("الامتحان ده اتمسح من الكورس، فأسئلته مش متاحة")
        } catch (error) {
            console.error("Error fetching exam data for grading:", error)
            toast.error("فشل في تحميل بيانات الاختبار")
        }
    }

    const saveGrades = async () => {
        if (!selectedSubmission || !currentExamData) return
        setIsSubmittingGrade(true)

        try {
            // graded on the server: MCQ marks come from the private answer key the browser never has
            const res = await fetch("/api/instructor/exams/grade", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ submissionId: selectedSubmission.id, scores: gradingScores, notes: gradingNotes }),
            })
            const data = await res.json().catch(() => ({}))
            if (!res.ok) throw new Error(data.error || "فشل")

            toast.success(`تم حفظ التصحيح! الدرجة النهائية ${data.score}%`)
            setIsGradingSheetOpen(false)
            fetchStudentData(instructor?.uid) // Refresh data
        } catch (error: any) {
            console.error("Error saving grades:", error)
            toast.error(error?.message || "حدث خطأ أثناء حفظ التصحيح")
        } finally {
            setIsSubmittingGrade(false)
        }
    }

    async function fetchStudentData(instructorId: string) {
        setIsLoading(true)
        try {
            // 1. Fetch Student Profile
            let studentData: any = null
            try {
                const apiRes = await fetch(`/api/instructor/students?studentId=${studentId}`)
                if (apiRes.ok) {
                    const apiJson = await apiRes.json()
                    studentData = apiJson.student
                }
            } catch {}

            if (!studentData) {
                const profileSnap = await getDoc(doc(db, "profiles", studentId as string))
                if (profileSnap.exists()) {
                    studentData = profileSnap.data()
                }
            }

            if (studentData) {
                setStudentProfile(studentData)
            } else {
                toast.error("بروفايل الطالب غير موجود")
                router.push("/instructor/students")
                return
            }

            // 2. Fetch Instructor Courses to filter data
            const coursesQ = query(collection(db, "courses"), where("instructor_id", "==", instructorId))
            const coursesSnap = await getDocs(coursesQ)
            const coursesMap = new Map<string, any>(coursesSnap.docs.map(doc => [doc.id, { id: doc.id, ...doc.data() }]))
            setInstructorCourses(coursesMap)
            const courseIds = Array.from(coursesMap.keys())

            if (courseIds.length === 0) {
                setEnrollments([])
                setSubmissions([])
                setIsLoading(false)
                return
            }

            // 3. Fetch Enrollments for this student in these courses
            const enrollmentsQ = query(
                collection(db, "enrollments"),
                where("instructor_id", "==", instructorId),
                where("student_id", "==", studentId)
            )
            const enrollmentsSnap = await getDocs(enrollmentsQ)
            setEnrollments(enrollmentsSnap.docs.filter(doc => coursesMap.has(doc.data().course_id)).map(doc => ({
                id: doc.id,
                ...doc.data(),
                ...(({ done, total, percent }) => ({ done, total, progress: percent }))(courseProgress(coursesMap.get(doc.data().course_id), doc.data().completed_lessons)),
                courseTitle: coursesMap.get(doc.data().course_id)?.title || "كورس غير معروف"
            })))

            // 4. Fetch Submissions
            const subsQ = query(
                collection(db, "submissions"),
                where("instructor_id", "==", instructorId),
                where("student_id", "==", studentId)
            )
            const subsSnap = await getDocs(subsQ)
            const allSubs = subsSnap.docs.map(doc => ({ ...(doc.data() as any), id: doc.id }))
            // Filter submissions to only those belonging to instructor's courses
            setSubmissions(allSubs.filter(s => courseIds.includes(s.course_id)))

        } catch (error) {
            console.error("Error fetching student data:", error)
            toast.error("فشل في تحميل بيانات الطالب")
        } finally {
            setIsLoading(false)
        }
    }

    const handleKick = async () => {
        if (!window.confirm("هل أنت متأكد من استبعاد الطالب من جميع كورساتك؟ لا يمكن التراجع عن هذا الإجراء.")) return

        setIsActionLoading(true)
        try {
            const res = await fetch("/api/instructor/students/kick", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ studentId: studentId as string }),
            })

            const data = await res.json().catch(() => ({}))
            if (!res.ok) {
                throw new Error(data.error || "فشل استبعاد الطالب")
            }

            toast.success("تم استبعاد الطالب بنجاح")
            router.push("/instructor/students")
        } catch (error: any) {
            console.error("Kick error:", error)
            toast.error(error.message || "حدث خطأ أثناء استبعاد الطالب")
        } finally {
            setIsActionLoading(false)
        }
    }

    const onHold = enrollments.some((e) => e.status === "on_hold")

    const subTime = (s: any) => dateMs(s?.submitted_at)
    const lessonTitle = (s: any) => {
        for (const m of instructorCourses.get(s.course_id)?.modules || []) for (const l of m.lessons || []) if (String(l.id) === String(s.lesson_id)) return l.title
        return ""
    }
    // only the latest attempt of each exam can get a retake button
    const latestAttempt = new Map<string, number>()
    for (const s of submissions) latestAttempt.set(`${s.course_id}_${s.lesson_id}`, Math.max(latestAttempt.get(`${s.course_id}_${s.lesson_id}`) || 0, s.attempt || 1))

    const grantRetake = async () => {
        if (!retakeFor) return
        setRetakeBusy(true)
        try {
            const res = await fetch("/api/instructor/exams/retake", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ studentId, courseId: retakeFor.course_id, lessonId: retakeFor.lesson_id, reason: retakeReason }),
            })
            const data = await res.json().catch(() => ({}))
            if (!res.ok) throw new Error(data.error || "فشل")
            toast.success(`تمام، الطالب يقدر يدخل المحاولة رقم ${data.attempt}. نتيجته القديمة محفوظة.`)
            setRetakeFor(null)
            setRetakeReason("")
        } catch (e: any) {
            toast.error(e.message)
        } finally {
            setRetakeBusy(false)
        }
    }

    const handleHold = async (action: "hold" | "release") => {
        setIsActionLoading(true)
        try {
            const res = await fetch("/api/instructor/students/hold", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ studentId: studentId as string, action, reasonType: holdReason, reasonText: holdText }),
            })
            const data = await res.json().catch(() => ({}))
            if (!res.ok) throw new Error(data.error || "فشل تنفيذ الإجراء")
            toast.success(action === "hold" ? "تم استبعاد الطالب مؤقتاً" : "تم فك الاستبعاد المؤقت")
            if (data.warnNoPhone) toast.warning("رقم موبايلك مش مسجل في البروفايل، فالطالب مش هيقدر يتواصل معاك على واتساب")
            setHoldOpen(false)
            setHoldText("")
            if (instructor?.uid) fetchStudentData(instructor.uid)
        } catch (error: any) {
            toast.error(error.message || "حدث خطأ")
        } finally {
            setIsActionLoading(false)
        }
    }

    if (isLoading) {
        return <AnalyticsSkeleton />
    }

    const stats = {
        totalCourses: enrollments.length,
        avgProgress: averageProgress(enrollments, (id) => instructorCourses.get(id)),
        avgScore: submissions.length > 0
            ? Math.round(submissions.reduce((acc, curr) => acc + (curr.score || 0), 0) / submissions.length)
            : 0,
        completedModules: enrollments.reduce((acc, curr) => {
            const courseData = instructorCourses.get(curr.course_id)
            if (!courseData || !courseData.modules) return acc

            const completedLessons = curr.completed_lessons || []
            const finishedModules = courseData.modules.filter((mod: any) =>
                mod.lessons && mod.lessons.length > 0 && mod.lessons.every((les: any) => completedLessons.map(String).includes(String(les.id)))
            )
            return acc + finishedModules.length
        }, 0)
    }

    return (
        <div className="container py-10 space-y-8 font-arabic animate-in fade-in duration-500">
            {/* Header & Navigation */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 border-b pb-8">
                <div className="flex items-center gap-6">
                    <Button variant="outline" size="icon" onClick={() => router.back()} className="rounded-full h-12 w-12 hover:bg-primary hover:text-white transition-all shadow-sm">
                        <ArrowRight className="h-6 w-6" />
                    </Button>
                    <div className="flex items-center gap-5">
                        <div className="h-20 w-20 rounded-2xl bg-primary/10 flex items-center justify-center text-primary font-bold text-3xl border-2 border-primary/20 shadow-inner overflow-hidden">
                            {studentProfile?.avatar_url ? (
                                <img src={studentProfile.avatar_url} alt={studentProfile.full_name} className="w-full h-full object-cover" />
                            ) : (
                                studentProfile?.full_name?.charAt(0) || "S"
                            )}
                        </div>
                        <div>
                            <h1 className="text-3xl font-black tracking-tight">{studentProfile?.full_name}</h1>
                            <div className="flex flex-wrap gap-3 mt-2">
                                <Badge variant="secondary" className="gap-1.5 px-3 py-1 text-xs">
                                    <Mail className="h-3.5 w-3.5" />
                                    {studentProfile?.email}
                                </Badge>
                                {onHold ? (
                                    <Badge variant="outline" className="gap-1.5 px-3 py-1 text-xs border-amber-400 text-amber-600">
                                        <PauseCircle className="h-3.5 w-3.5" />
                                        مستبعد مؤقتاً
                                    </Badge>
                                ) : (
                                    <Badge variant="outline" className="gap-1.5 px-3 py-1 text-xs border-primary/30 text-primary">
                                        <Activity className="h-3.5 w-3.5" />
                                        طالب نشط
                                    </Badge>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
                <div className="flex gap-3 flex-wrap">
                    {onHold ? (
                        <Button variant="outline" className="gap-2 px-6 rounded-xl border-emerald-500 text-emerald-600 hover:bg-emerald-50" onClick={() => handleHold("release")} disabled={isActionLoading}>
                            <PlayCircle className="h-4 w-4" />
                            فك الاستبعاد المؤقت
                        </Button>
                    ) : (
                        <Button variant="outline" className="gap-2 px-6 rounded-xl border-amber-500 text-amber-600 hover:bg-amber-50" onClick={() => setHoldOpen(true)} disabled={isActionLoading || enrollments.length === 0}>
                            <PauseCircle className="h-4 w-4" />
                            استبعاد الطالب مؤقتاً
                        </Button>
                    )}
                    <Button variant="destructive" className="gap-2 px-6 rounded-xl hover:shadow-lg transition-all" onClick={handleKick} disabled={isActionLoading}>
                        {isActionLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserMinus className="h-4 w-4" />}
                        استبعاد من الكورسات
                    </Button>
                </div>
            </div>

            {/* Stats Grid */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[
                    { label: "الكورسات المشترك بها", value: stats.totalCourses, icon: GraduationCap, color: "bg-blue-50 text-blue-600" },
                    { label: "متوسط التقدم الحالي", value: `${stats.avgProgress}%`, icon: TrendingUp, color: "bg-orange-50 text-orange-600" },
                    { label: "متوسط الدرجات", value: `${stats.avgScore}%`, icon: Award, color: "bg-green-50 text-green-600" },
                    { label: "الوحدات المكتملة", value: stats.completedModules, icon: CheckCircle2, color: "bg-purple-50 text-purple-600" },
                ].map((stat, i) => (
                    <Card key={i} className="border-none shadow-sm bg-zinc-50/50 hover:bg-zinc-100/50 transition-colors">
                        <CardContent className="p-6 flex flex-col items-center text-center gap-2">
                            <div className={`p-3 rounded-xl ${stat.color}`}>
                                <stat.icon className="h-6 w-6" />
                            </div>
                            <p className="text-2xl font-black">{stat.value}</p>
                            <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">{stat.label}</p>
                        </CardContent>
                    </Card>
                ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                {/* Left Column: Details & Contact */}
                <div className="lg:col-span-1 space-y-6">
                    <Card className="border-2 shadow-xl overflow-hidden">
                        <CardHeader className="bg-primary/5 border-b">
                            <CardTitle className="text-lg font-bold flex items-center gap-2">
                                <Users className="h-5 w-5 text-primary" />
                                معلومات التواصل
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="p-6 space-y-6">
                            <div className="space-y-4">
                                <div className="flex items-start gap-4 p-4 rounded-xl bg-muted/20">
                                    <Phone className="h-5 w-5 text-muted-foreground mt-1" />
                                    <div>
                                        <p className="text-[10px] font-bold text-muted-foreground">رقم هاتف الطالب</p>
                                        <p className="font-bold text-lg tabular-nums">{studentProfile?.phone || "غير متوفر"}</p>
                                    </div>
                                </div>
                                <div className="flex items-start gap-4 p-4 rounded-xl bg-muted/20">
                                    <MessageSquare className="h-5 w-5 text-muted-foreground mt-1" />
                                    <div>
                                        <p className="text-[10px] font-bold text-muted-foreground">رقم هاتف ولي الأمر</p>
                                        <p className="font-bold text-lg tabular-nums">{studentProfile?.parent_phone || "غير متوفر"}</p>
                                    </div>
                                </div>
                                <div className="flex items-start gap-4 p-4 rounded-xl bg-muted/20">
                                    <Calendar className="h-5 w-5 text-muted-foreground mt-1" />
                                    <div>
                                        <p className="text-[10px] font-bold text-muted-foreground">تاريخ الانضمام للأكاديمية</p>
                                        <p className="font-bold text-lg">
                                            {studentProfile?.created_at ? new Date(studentProfile.created_at).toLocaleDateString('ar-EG', { year: 'numeric', month: 'long', day: 'numeric' }) : "غير معروف"}
                                        </p>
                                    </div>
                                </div>
                            </div>
                        </CardContent>
                    </Card>
                </div>

                {/* Right Column: Progress & Performance */}
                <div className="lg:col-span-2 space-y-8">
                    {/* Course Progress */}
                    <section className="space-y-4">
                        <h2 className="text-2xl font-black flex items-center gap-3">
                            <GraduationCap className="h-7 w-7 text-primary" />
                            التقدم الدراسي في كورساتي
                        </h2>
                        <div className="grid grid-cols-1 gap-4">
                            {enrollments.length > 0 ? enrollments.map((enr) => (
                                <Card key={enr.id} className="group hover:border-primary/40 transition-all border-2">
                                    <CardContent className="p-6">
                                        <div className="flex flex-col md:flex-row justify-between gap-6">
                                            <div className="flex-1 space-y-4">
                                                <div className="flex flex-wrap items-center gap-3">
                                                    <h3 className="text-xl font-black group-hover:text-primary transition-colors">{enr.courseTitle}</h3>
                                                    {enr.progress >= 100 && <Badge className="bg-green-600 text-[10px]">مكتمل</Badge>}
                                                </div>
                                                <div className="space-y-2">
                                                    <div className="flex justify-between text-xs font-bold px-1">
                                                        <span>نسبة الإنجاز</span>
                                                        <span>{enr.progress}%</span>
                                                    </div>
                                                    <Progress value={enr.progress} className="h-2.5" />
                                                </div>
                                                <div className="flex items-center gap-4 text-xs text-muted-foreground font-bold">
                                                    <span className="flex items-center gap-1.5 bg-muted/50 px-3 py-1 rounded-full">
                                                        <CheckCircle2 className="h-3.5 w-3.5" />
                                                        خلّص {enr.done} من {enr.total}
                                                    </span>
                                                    <span className="flex items-center gap-1.5 bg-muted/50 px-3 py-1 rounded-full">
                                                        <Calendar className="h-3.5 w-3.5" />
                                                        بدأ في {new Date(enr.enrolled_at).toLocaleDateString('ar-EG')}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                    </CardContent>
                                </Card>
                            )) : (
                                <div className="text-center py-12 bg-muted/10 rounded-3xl border-2 border-dashed">
                                    <p className="font-bold text-muted-foreground">لا توجد اشتراكات فعالة حالياً</p>
                                </div>
                            )}
                        </div>
                    </section>

                    {studentLog && (studentLog.requests.length > 0 || studentLog.retakes.length > 0) && (
                        <section className="space-y-3">
                            <h2 className="text-2xl font-black flex items-center gap-3">
                                <FileText className="h-7 w-7 text-primary" />
                                طلبات الدعم والإعادات
                            </h2>
                            <Card className="border-2">
                                <CardContent className="p-0 divide-y">
                                    {studentLog.retakes.map((g, i) => (
                                        <div key={`g${i}`} className="p-4 flex items-start justify-between gap-3 text-sm">
                                            <div>
                                                <div className="font-bold">↻ اتسمحله يعيد &quot;{g.title}&quot; — {g.course_title}</div>
                                                <div className="text-xs text-muted-foreground mt-0.5">السبب: {g.reason}</div>
                                            </div>
                                            <div className="text-left shrink-0">
                                                <span className={`text-[11px] font-bold rounded-full px-2 py-0.5 ${g.by_role === "المدرس" ? "bg-violet-500/15 text-violet-700 dark:text-violet-300" : "bg-sky-500/15 text-sky-700 dark:text-sky-300"}`}>
                                                    بإذن {g.by_role === "المدرس" ? g.by_name : `${g.by_role} (${g.by_name})`}
                                                </span>
                                                <div className="text-[11px] text-muted-foreground mt-1">{new Date(g.at).toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" })}</div>
                                            </div>
                                        </div>
                                    ))}
                                    {studentLog.requests.map((r) => (
                                        <Link key={r.id} href={`/instructor/requests/${r.id}`} className="p-4 flex items-start justify-between gap-3 text-sm hover:bg-muted/30">
                                            <div>
                                                <div className="font-bold">طلب دعم #{r.number} — {r.course_title}</div>
                                                <div className="text-xs text-muted-foreground mt-0.5">حوّله {r.transferred_by_name || "دعم المنصة"} • {new Date(r.transferred_at).toLocaleDateString("ar-EG")}</div>
                                            </div>
                                            <span className={`shrink-0 text-[11px] font-bold rounded-full px-2 py-0.5 ${r.status === "closed" ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : r.owner !== "instructor" ? "bg-muted" : r.overdue ? "bg-rose-500/15 text-rose-700 dark:text-rose-300" : "bg-amber-500/15 text-amber-700 dark:text-amber-300"}`}>
                                                {r.status === "closed" ? (r.outcome === "unsolved" ? "اتقفل من غير حل" : "اتحل") : r.owner !== "instructor" ? "مع دعم المنصة" : r.overdue ? "متأخر" : "مفتوح"}
                                            </span>
                                        </Link>
                                    ))}
                                </CardContent>
                            </Card>
                        </section>
                    )}

                    {/* Performance History */}
                    <section className="space-y-4">
                        <h2 className="text-2xl font-black flex items-center gap-3">
                            <FileText className="h-7 w-7 text-primary" />
                            سجل الاختبارات والواجبات
                        </h2>
                        <Card className="border-2">
                            <CardContent className="p-0">
                                {submissions.length > 0 ? (
                                    <div className="divide-y-2 divide-muted/30">
                                        {[...submissions].sort((a, b) => subTime(b) - subTime(a)).map((sub, idx) => (
                                            <div key={sub.id || idx} className="p-6 hover:bg-muted/30 transition-colors flex items-center justify-between gap-4">
                                                <div className="flex items-center gap-4">
                                                    <div className={`h-12 w-12 rounded-xl flex items-center justify-center ${sub.type === 'assignment' ? 'bg-blue-100 text-blue-600' : 'bg-primary/10 text-primary'}`}>
                                                        {sub.type === 'assignment' ? <FileText className="h-6 w-6" /> : <Award className="h-6 w-6" />}
                                                    </div>
                                                    <div>
                                                        <p className="font-black text-lg">
                                                            {lessonTitle(sub) || (sub.type === 'assignment' ? "واجب منزلي" : "اختبار")} - {instructorCourses.get(sub.course_id)?.title || "الكورس"}
                                                        </p>
                                                        <p className="text-xs text-muted-foreground font-bold">
                                                            {formatDateTime(sub.submitted_at) || "غير معروف"}
                                                        </p>
                                                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                                                            <span className={`text-[11px] font-bold rounded-full px-2 py-0.5 ${(sub.attempt || 1) > 1 ? "bg-violet-500/15 text-violet-700 dark:text-violet-300" : "bg-muted text-muted-foreground"}`}>
                                                                {(sub.attempt || 1) > 1
                                                                    ? `محاولة ${sub.attempt} • بإذن ${sub.retake?.granted_by_role === "support" ? `دعم المنصة (${sub.retake?.granted_by_name})` : sub.retake?.granted_by_role === "admin" ? "إدارة المنصة" : sub.retake?.granted_by_name || "المدرس"}`
                                                                    : "المحاولة الأولى"}
                                                            </span>
                                                            {sub.retake?.reason && <span className="text-[11px] text-muted-foreground">السبب: {sub.retake.reason}</span>}
                                                            {(sub.attempt || 1) < (latestAttempt.get(`${sub.course_id}_${sub.lesson_id}`) || 1) && (
                                                                <span className="text-[11px] font-bold rounded-full px-2 py-0.5 bg-zinc-500/10 text-muted-foreground">اتعادت</span>
                                                            )}
                                                        </div>
                                                        {(sub.attempt || 1) === latestAttempt.get(`${sub.course_id}_${sub.lesson_id}`) && sub.lesson_id && (
                                                            <Button size="sm" className="h-8 mt-2 text-xs font-bold gap-1 bg-violet-600 hover:bg-violet-700 text-white shadow-sm" onClick={() => setRetakeFor(sub)}>
                                                                ↻ اسمحله يعيد الامتحان
                                                            </Button>
                                                        )}
                                                    </div>
                                                </div>
                                                <div className="text-right flex flex-col items-end gap-1">
                                                    {sub.needs_grading ? (
                                                        <div className="flex flex-col items-end gap-2">
                                                            <Badge className="bg-blue-600 animate-pulse text-[10px] px-3 py-1">في انتظار التصحيح</Badge>
                                                            <Button size="sm" variant="outline" className="h-8 gap-1 text-xs border-blue-200 text-blue-700 hover:bg-blue-50" onClick={() => openGradingSheet(sub)}>
                                                                <FileText className="h-3 w-3" />
                                                                تصحيح الآن
                                                            </Button>
                                                        </div>
                                                    ) : (
                                                        <div className={`text-2xl font-black px-4 py-1.5 rounded-2xl ${sub.score >= 50 ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                                                            {sub.score}%
                                                        </div>
                                                    )}
                                                    <p className="text-[10px] font-bold text-muted-foreground mt-1 tracking-widest uppercase">النتيجة النهائية</p>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <div className="text-center py-16">
                                        <FileText className="h-12 w-12 text-muted-foreground mx-auto mb-4 opacity-20" />
                                        <p className="font-bold text-muted-foreground">لم يتم تسليم أي واجبات أو اختبارات بعد</p>
                                    </div>
                                )}
                            </CardContent>
                        </Card>
                    </section>
                </div>
            </div>

            {/* Grading Sheet */}
            <Sheet open={isGradingSheetOpen} onOpenChange={setIsGradingSheetOpen}>
                <SheetContent side="left" className="w-full sm:max-w-2xl overflow-y-auto font-arabic">
                    <SheetHeader className="text-right border-b pb-6">
                        <SheetTitle className="text-2xl font-black">تصحيح إجابات الطالب</SheetTitle>
                        <SheetDescription className="text-sm font-bold">
                            قم بمراجعة الإجابات المقالية ورصد الدرجة المستحقة لكل سؤال.
                        </SheetDescription>
                    </SheetHeader>

                    {selectedSubmission && currentExamData && (
                        <div className="py-8 space-y-8">
                            <div className="bg-primary/5 p-4 rounded-xl border border-primary/10 mb-6">
                                <h4 className="font-bold text-primary mb-1">{instructorCourses.get(selectedSubmission.course_id)?.title}</h4>
                                <p className="text-xs text-muted-foreground font-bold">تاريخ التسليم: {formatDateTime(selectedSubmission.submitted_at) || "غير معروف"}</p>
                            </div>

                            {currentExamData.questions.map((q: any, idx: number) => {
                                if (q.type !== 'essay') return null;
                                return (
                                    <Card key={idx} className="border-2 shadow-sm">
                                        <CardHeader className="bg-muted/30 pb-3">
                                            <div className="flex justify-between items-start">
                                                <Badge variant="outline" className="mb-2">سؤال مقالي {idx + 1}</Badge>
                                                <Badge className="bg-zinc-800 text-[10px]">{q.points || 1} نقاط</Badge>
                                            </div>
                                            <h5 className="font-bold text-lg leading-relaxed">{q.text ? <MathText text={q.text} /> : "سؤال مقالي"}</h5>
                                            {(q.imageUrl || q.image_url) && (
                                                <div className="mt-4 border rounded-lg overflow-hidden max-w-sm bg-white">
                                                    <img src={`/api/storage/sign?url=${encodeURIComponent(q.imageUrl || q.image_url || "")}&courseId=${encodeURIComponent(selectedSubmission.course_id)}`} alt="" className="w-full h-auto" />
                                                </div>
                                            )}
                                        </CardHeader>
                                        <CardContent className="pt-6 space-y-4">
                                            <div className="space-y-2">
                                                <Label className="text-xs font-bold text-muted-foreground">إجابة الطالب:</Label>
                                                <div className="p-4 rounded-xl bg-muted/40 border text-sm leading-relaxed min-h-[100px]">
                                                    <AnswerView text={selectedSubmission.answers?.[q.id]} images={selectedSubmission.answer_images?.[q.id]} />
                                                </div>
                                                <PasteFlag info={selectedSubmission.suspicious_paste?.[q.id]} />
                                            </div>
                                            <div className="space-y-2">
                                                <Label className="text-xs font-bold text-primary">رصد الدرجة (من {q.points || 1}):</Label>
                                                <Input
                                                    type="number"
                                                    min="0"
                                                    max={q.points || 1}
                                                    step="0.5"
                                                    value={gradingScores[q.id] || 0}
                                                    onChange={(e) => setGradingScores({ ...gradingScores, [q.id]: parseFloat(e.target.value) })}
                                                    className="font-bold text-lg h-12 border-2 focus:border-primary"
                                                />
                                            </div>
                                            <div className="space-y-2">
                                                <Label className="text-xs font-bold text-muted-foreground">ملاحظتك للطالب على السؤال ده (هيشوفها في المراجعة):</Label>
                                                <textarea
                                                    value={gradingNotes[q.id] || ""}
                                                    onChange={(e) => setGradingNotes({ ...gradingNotes, [q.id]: e.target.value })}
                                                    maxLength={1000}
                                                    placeholder="مثلاً: فكرتك صح بس نسيت تذكر الخطوة التانية"
                                                    className="w-full min-h-20 rounded-xl border-2 bg-background p-3 text-sm leading-relaxed outline-none focus:border-primary"
                                                />
                                            </div>
                                        </CardContent>
                                    </Card>
                                )
                            })}
                        </div>
                    )}

                    <SheetFooter className="mt-8 border-t pt-6">
                        <Button className="w-full h-14 text-lg font-bold gap-2" onClick={saveGrades} disabled={isSubmittingGrade || !currentExamData}>
                            {isSubmittingGrade ? <Loader2 className="h-5 w-5 animate-spin" /> : <CheckCircle className="h-5 w-5" />}
                            اعتماد التصحيح وحفظ النتيجة
                        </Button>
                    </SheetFooter>
                </SheetContent>
            </Sheet>

            <Dialog open={holdOpen} onOpenChange={setHoldOpen}>
                <DialogContent className="font-arabic" dir="rtl">
                    <DialogHeader>
                        <DialogTitle>استبعاد {studentProfile?.full_name} مؤقتاً</DialogTitle>
                        <DialogDescription>الطالب مش هيقدر يفتح كورساتك لحد ما تفك الاستبعاد، وهيظهرله السبب وزرار يتواصل معاك على واتساب.</DialogDescription>
                    </DialogHeader>
                    <div className="space-y-2">
                        {([
                            ["homework", "لم يسلّم الواجب"],
                            ["absence", "متأخر عدد كبير من الحصص"],
                            ["other", "سبب آخر"],
                        ] as const).map(([k, label]) => (
                            <button
                                key={k}
                                type="button"
                                onClick={() => setHoldReason(k)}
                                className={`w-full text-right rounded-xl border-2 px-4 py-3 font-bold transition ${holdReason === k ? "border-amber-500 bg-amber-50 text-amber-900" : "border-muted hover:border-amber-300"}`}
                            >
                                {label}
                            </button>
                        ))}
                        <Label className="pt-2 block">{holdReason === "other" ? "اكتب السبب" : "ملاحظة للطالب (اختياري)"}</Label>
                        <Textarea value={holdText} onChange={(e) => setHoldText(e.target.value)} maxLength={300} placeholder={holdReason === "other" ? "مثلاً: لم يحضر الامتحان الشهري" : "مثلاً: سلّم واجب الحصة 5 وكلمني"} />
                    </div>
                    <DialogFooter className="gap-2">
                        <Button className="bg-amber-600 hover:bg-amber-700" onClick={() => handleHold("hold")} disabled={isActionLoading || (holdReason === "other" && holdText.trim().length < 3)}>
                            {isActionLoading && <Loader2 className="h-4 w-4 animate-spin ml-2" />}
                            استبعاد مؤقت
                        </Button>
                        <Button variant="outline" onClick={() => setHoldOpen(false)}>
                            إلغاء
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={!!retakeFor} onOpenChange={(o) => !o && setRetakeFor(null)}>
                <DialogContent dir="rtl" className="font-arabic">
                    <DialogHeader>
                        <DialogTitle>إعادة امتحان: {retakeFor ? lessonTitle(retakeFor) || "الامتحان" : ""}</DialogTitle>
                        <DialogDescription>نتيجته الحالية ({retakeFor?.score ?? 0}%) هتفضل محفوظة في ملفه، والمحاولة الجديدة هتتسجل جنبها إنها بإذنك.</DialogDescription>
                    </DialogHeader>
                    <div className="space-y-2">
                        <Label>السبب</Label>
                        <div className="flex flex-wrap gap-2">
                            {["ظرف صحي", "النت فصل أثناء الامتحان", "مشكلة في الجهاز", "ظرف عائلي"].map((r) => (
                                <button key={r} type="button" onClick={() => setRetakeReason(r)} className={`text-xs font-bold rounded-full px-3 py-1.5 border ${retakeReason === r ? "border-primary bg-primary/10 text-primary" : "bg-muted/40"}`}>
                                    {r}
                                </button>
                            ))}
                        </div>
                        <Input value={retakeReason} onChange={(e) => setRetakeReason(e.target.value)} maxLength={300} placeholder="أو اكتب السبب" />
                    </div>
                    <DialogFooter className="gap-2">
                        <Button onClick={grantRetake} disabled={retakeBusy || retakeReason.trim().length < 3}>
                            {retakeBusy && <Loader2 className="h-4 w-4 animate-spin ml-2" />}
                            اسمحله بمحاولة جديدة
                        </Button>
                        <Button variant="outline" onClick={() => setRetakeFor(null)}>
                            إلغاء
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    )
}
