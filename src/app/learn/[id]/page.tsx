"use client"

import { useState, useEffect } from "react"
import { useParams, useRouter } from "next/navigation"
import { Navbar } from "@/components/navbar"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"
import { courseProgress } from "@/lib/course-progress"
import {
    PlayCircle,
    CheckCircle2,
    ChevronRight,
    ChevronLeft,
    Menu,
    FileText,
    MessageSquare,
    Video,
    ClipboardList,
    HelpCircle,
    Lock,
    Search,
    Loader2
} from "lucide-react"
import { collection, query, where, getDocs, doc, getDoc, updateDoc, onSnapshot } from "firebase/firestore"
import { auth, db } from "@/lib/firebase/config"
import { onAuthStateChanged } from "firebase/auth"
import { toast } from "sonner"
import { SecureVideoPlayer } from "@/components/courses/secure-video-player"
import { SecurePdfViewer } from "@/components/pdf/secure-pdf-viewer"
import { InternalExam } from "@/components/courses/internal-exam"
import { onExam, type RunningExam } from "@/lib/exam-tab"
import {
    Sheet,
    SheetContent,
    SheetHeader,
    SheetTitle,
    SheetTrigger,
} from "@/components/ui/sheet"
import { motion, AnimatePresence } from "framer-motion"
import { LessonPlayerSkeleton } from "@/components/skeletons"
import { getRoleLabel, hasPermission } from "@/lib/permissions"

/** Admin (all permissions) or staff with "courses.review" may preview a course read-only without enrolling. */
function canPreviewAsBackoffice(role: unknown): boolean {
    return role === 'admin' || hasPermission(role, "courses.review")
}

export default function LearnPage() {
    const { id } = useParams()
    const router = useRouter()
    const [course, setCourse] = useState<any>(null)
    const [currentLesson, setCurrentLesson] = useState<any>(null)
    const [isLoading, setIsLoading] = useState(true)
    const [user, setUser] = useState<any>(null)
    const [submissions, setSubmissions] = useState<any[]>([])
    // several attempts can exist (teacher-granted retakes): the student sees the latest one
    const latestSubmission = (lessonId: string) => submissions.filter((s) => String(s.lesson_id) === String(lessonId)).sort((a, b) => (b.attempt || 1) - (a.attempt || 1))[0] || null
    const [completedLessons, setCompletedLessons] = useState<string[]>([])
    const progress = courseProgress(course, completedLessons).percent
    const [profile, setProfile] = useState<any>(null)
    const [isCheckingRestrictions, setIsCheckingRestrictions] = useState(true)
    const [isSidebarHidden, setIsSidebarHidden] = useState(false)
    const [isSheetOpen, setIsSheetOpen] = useState(false)
    const [fileMediaUrl, setFileMediaUrl] = useState<string>("")
    const [holdInfo, setHoldInfo] = useState<any>(null)
    // the exam being sat right now: every other lesson is closed until it is handed in (the server refuses them too)
    const [exam, setExam] = useState<RunningExam | null>(null)
    const closedByExam = !!exam && !(exam.courseId === id && String(exam.lessonId) === String(currentLesson?.id))

    useEffect(
        () =>
            onExam((e) => {
                setExam(e)
                // handed in: the texts of the other lessons may come now
                if (!e) {
                    fetch(`/api/courses/lessons?courseId=${id}`, { cache: "no-store" })
                        .then((r) => (r.ok ? r.json() : null))
                        .then((d) => d?.modules && setCourse((c: any) => (c ? { ...c, modules: d.modules } : c)))
                        .catch(() => {})
                }
            }),
        [id],
    )

    useEffect(() => {
        if (currentLesson?.type === 'file' && id && currentLesson?.id && !closedByExam) {
            let active = true
            fetch(`/api/video/token?courseId=${id}&lessonId=${currentLesson.id}`)
                .then(res => res.json())
                .then(data => {
                    if (active && data.url) {
                        setFileMediaUrl(data.url)
                    }
                })
                .catch(err => console.error("Failed to load secure file URL:", err))
            return () => { active = false }
        } else {
            setFileMediaUrl("")
        }
    }, [id, currentLesson?.id, currentLesson?.type, closedByExam])

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
            setUser(currentUser)
            if (!currentUser) {
                router.push("/login")
            }
        })
        return () => unsubscribe()
    }, [router])

    useEffect(() => {
        async function fetchCourseAndEnrollment() {
            if (!id || !user) return
            try {
                // 0. Fetch profile and private profile (for fixed student_id and email)
                const [pDoc, privDoc] = await Promise.all([
                    getDoc(doc(db, "profiles", user.uid)),
                    getDoc(doc(db, "profiles_private", user.uid)).catch(() => null)
                ])
                const pData = pDoc.exists() ? pDoc.data() : {}
                const privData = privDoc && privDoc.exists() ? privDoc.data() : {}
                const fullProfile = { ...pData, ...privData }
                setProfile(fullProfile)

                // 1. Fetch course first so we know if the user is the instructor owner
                const courseRef = doc(db, "courses", id as string)
                // a course that isn't published yet answers "not allowed" to outsiders
                const courseSnap = await getDoc(courseRef).catch(() => null)

                if (!courseSnap?.exists()) {
                    router.push("/courses")
                    return
                }

                const courseData = { id: courseSnap.id, ...courseSnap.data() } as any
                setCourse(courseData)

                const isInstructorOwner = courseData.instructor_id === user.uid
                // Admin, or staff allowed to review courses (content reviewers), may preview read-only
                const isBackofficePreviewer = canPreviewAsBackoffice((fullProfile as any).role)
                const isPreviewMode = isBackofficePreviewer || isInstructorOwner

                // 2. Check enrollment
                const enrollmentRef = doc(db, "enrollments", `${user.uid}_${id}`)
                const enrollmentSnap = await getDoc(enrollmentRef)

                if ((!enrollmentSnap.exists() || enrollmentSnap.data()?.status === "refunded") && !isPreviewMode) {
                    router.push(`/restricted-access?reason=course&courseId=${id}`)
                    return
                }

                if (enrollmentSnap.exists() && enrollmentSnap.data()?.status === "on_hold" && !isPreviewMode) {
                    setHoldInfo(enrollmentSnap.data()?.hold || {})
                    return
                }

                if (enrollmentSnap.exists()) {
                    const enrollmentData = enrollmentSnap.data()
                    setCompletedLessons(enrollmentData.completed_lessons || [])
                } else {
                    // Preview mode (admin or instructor owner)
                    setCompletedLessons([])
                }

                // What is inside the lessons comes from the server, which checks again that this person is in the course
                const inside = await fetch(`/api/courses/lessons?courseId=${id}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
                if (inside?.modules) {
                    courseData.modules = inside.modules
                    setCourse({ ...courseData })
                } else toast.error("محتوى الدروس ما حمّلش كله، حدّث الصفحة")

                // Set initial lesson: the exam that is still running, else the first one
                if (inside?.exam) setExam(inside.exam)
                const running = inside?.exam?.courseId === id ? courseData.modules?.flatMap((m: any) => m.lessons || []).find((l: any) => String(l.id) === inside.exam.lessonId) : null
                if (running || courseData.modules?.[0]?.lessons?.[0]) {
                    const firstLesson = running || courseData.modules[0].lessons[0]
                    setCurrentLesson(firstLesson)

                    // Auto-hide sidebar if first lesson is exam/assignment
                    if (firstLesson?.type === 'exam' || firstLesson?.type === 'assignment') {
                        setIsSidebarHidden(true)
                    }
                }

                // 3. Listen to submissions in real-time
                const submissionsQ = query(
                    collection(db, "submissions"),
                    where("student_id", "==", user.uid),
                    where("course_id", "==", id as string)
                )

                const unsubSubmissions = onSnapshot(submissionsQ, (snapshot) => {
                    setSubmissions(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })))
                })

                return () => unsubSubmissions()

            } catch (error) {
                console.error("Error loading learn page:", error)
            } finally {
                setIsLoading(false)
            }
        }
        let unsubSub: any;
        if (user) {
            fetchCourseAndEnrollment().then(cleanup => {
                unsubSub = cleanup
            })
        }
        return () => {
            if (unsubSub) unsubSub()
        }
    }, [id, user, router])

    const isLessonLocked = (lesson: any) => {
        if (!course || !lesson) return false

        // Instructors viewing their own course or Admins have full access to all lessons in preview
        if (canPreviewAsBackoffice(profile?.role) || course.instructor_id === user?.uid) {
            return false
        }

        // If the course is not tied to a specific grade level, it has no lesson restrictions
        if (!course.grade_level) return false

        const flatLessons = course.modules?.flatMap((m: any) => m.lessons) || []
        const lessonIndex = flatLessons.findIndex((l: any) => l.id === lesson.id)

        // Progressive Locking: Subsequent lessons are blocked until previous Assessments are passed
        for (let i = 0; i < lessonIndex; i++) {
            const prev = flatLessons[i];

            if (prev.type === 'exam' || prev.type === 'assignment') {
                const submission = submissions.find(s => String(s.lesson_id) === String(prev.id))
                if (!submission) return true
                if (prev.type === 'exam' && (submission.score || 0) < 50) return true
            }
            // Note: Videos and Files do not block the next lesson anymore, 
            // allowing students to access content and exams freely while ensuring 
            // they pass assessments before moving further in the track.
        }

        return false
    }

    const handleLessonComplete = async (lessonId: string) => {
        try {
            if (completedLessons.map(String).includes(String(lessonId))) {
                toast.info("هذا الدرس مكتمل بالفعل")
                return
            }

            // In preview mode for instructor or admin, mark complete locally without calling progress API
            if (canPreviewAsBackoffice(profile?.role) || course?.instructor_id === user?.uid) {
                setCompletedLessons(prev => [...prev, lessonId])
                toast.success("وضع المعاينة: تم تعليم الدرس كمكتمل للتجربة")
                return
            }

            const res = await fetch("/api/courses/progress", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    courseId: id,
                    lessonId: lessonId,
                }),
            })

            if (!res.ok) {
                const errData = await res.json().catch(() => ({}))
                throw new Error(errData.error || "فشل تحديث التقدم")
            }

            const data = await res.json()
            setCompletedLessons(data.completed_lessons || [...completedLessons, lessonId])
            toast.success("تم إكمال الدرس وتحديث التقدم! 🎉")
        } catch (error: any) {
            console.error("Update progress error:", error)
            toast.error(error.message || "فشل في تحديث التقدم")
        }
    }

    if (isLoading) {
        return <LessonPlayerSkeleton />
    }

    if (holdInfo) {
        const waText = encodeURIComponent(`السلام عليكم، أنا ${profile?.full_name || "طالب"} في كورس "${course?.title || ""}" على منصة المنارة، واتستبعدت مؤقتاً بسبب: ${holdInfo.reason || ""}. عايز أتواصل مع حضرتك علشان أرجع.`)
        return (
            <div className="flex min-h-screen flex-col">
                <Navbar />
                <div className="flex flex-1 items-center justify-center p-6" dir="rtl">
                    <div className="max-w-md w-full rounded-3xl border-2 border-amber-300 bg-amber-50 dark:bg-amber-950/30 p-8 text-center space-y-4 shadow-xl">
                        <div className="text-5xl">⏸️</div>
                        <h1 className="text-2xl font-black">تم استبعادك مؤقتاً من الكورس</h1>
                        {course?.title && <p className="font-bold text-muted-foreground">{course.title}</p>}
                        <div className="rounded-2xl bg-white dark:bg-background border p-4 text-right space-y-1">
                            <div className="text-sm text-muted-foreground">السبب</div>
                            <div className="font-bold text-lg">{holdInfo.reason || "—"}</div>
                            {holdInfo.note && <div className="text-sm">{holdInfo.note}</div>}
                        </div>
                        <p className="text-sm text-muted-foreground">تواصل مع تيم المستر علشان توضح موقفك، وأول ما المستر يفك الاستبعاد هتقدر تكمّل من مكانك.</p>
                        {holdInfo.contact_phone ? (
                            <a
                                href={`https://wa.me/${holdInfo.contact_phone}?text=${waText}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center justify-center gap-2 w-full rounded-2xl bg-[#25D366] hover:bg-[#1ebe5b] text-white font-black py-3 text-lg"
                            >
                                تواصل مع تيم المستر (واتساب)
                            </a>
                        ) : (
                            <p className="text-sm font-bold text-amber-800">رقم التواصل مش متاح حالياً، تواصل مع الدعم.</p>
                        )}
                        <Button variant="outline" className="w-full" onClick={() => router.push("/dashboard")}>
                            رجوع
                        </Button>
                    </div>
                </div>
            </div>
        )
    }



    const CourseSidebar = () => (
        <div className="flex flex-col h-full bg-background border-r overflow-y-auto">
            <div className="p-6 border-b">
                <h2 className="font-bold text-lg mb-2 line-clamp-1">{course?.title}</h2>
                <div className="space-y-2">
                    <div className="flex justify-between text-xs text-muted-foreground">
                        <span>التقدم: {progress}%</span>
                    </div>
                    <Progress value={progress} className="h-1.5" />
                </div>
            </div>
            <div className="flex-1">
                {course?.modules?.map((module: any, mIdx: number) => (
                    <div key={module.id} className="border-b last:border-0">
                        <div className="bg-muted/30 px-6 py-3 text-xs font-bold text-muted-foreground uppercase tracking-wider">
                            الوحدة {mIdx + 1}: {module.title}
                        </div>
                        <div className="flex flex-col">
                            {module.lessons?.map((lesson: any, lIdx: number) => {
                                const locked = isLessonLocked(lesson)
                                return (
                                    <button
                                        key={lesson.id}
                                        onClick={() => {
                                            if (locked) {
                                                toast.error("هذا الدرس مغلق. يرجى إكمال الاختبارات/الواجبات السابقة أولاً.")
                                                return
                                            }
                                            setCurrentLesson(lesson)
                                            if (lesson.type === 'exam' || lesson.type === 'assignment') {
                                                setIsSidebarHidden(true)
                                            } else {
                                                setIsSidebarHidden(false)
                                            }

                                            // Auto-close sheet on mobile
                                            setIsSheetOpen(false)
                                        }}
                                        className={`flex items-center gap-3 px-6 py-4 text-sm text-right transition-colors hover:bg-muted/50 ${currentLesson?.id === lesson.id ? "bg-primary/5 text-primary border-r-2 border-primary" : ""
                                            } ${locked ? "opacity-50 cursor-not-allowed" : ""}`}
                                    >
                                        <div className="shrink-0 flex items-center gap-2">
                                            <div className="relative">
                                                {locked ? (
                                                    <Lock className="h-4 w-4 text-muted-foreground" />
                                                ) : (
                                                    <>
                                                        {(lesson.type === 'video' || !lesson.type) && <Video className={`h-4 w-4 ${currentLesson?.id === lesson.id ? "animate-pulse" : "text-muted-foreground/50"}`} />}
                                                        {lesson.type === 'file' && <FileText className={`h-4 w-4 ${currentLesson?.id === lesson.id ? "" : "text-muted-foreground/50"}`} />}
                                                        {lesson.type === 'assignment' && <ClipboardList className={`h-4 w-4 ${currentLesson?.id === lesson.id ? "" : "text-muted-foreground/50"}`} />}
                                                        {lesson.type === 'exam' && <HelpCircle className={`h-4 w-4 ${currentLesson?.id === lesson.id ? "" : "text-muted-foreground/50"}`} />}
                                                    </>
                                                )}
                                            </div>
                                        </div>
                                        <span className="flex-1 line-clamp-1">{lesson.title}</span>
                                    </button>
                                )
                            })}
                        </div>
                    </div>
                ))}
            </div>
        </div>
    )

    return (
        <div className="flex h-screen flex-col">
            <Navbar />
            <div className="flex flex-1 overflow-hidden">
                {/* Desktop Sidebar */}
                <AnimatePresence initial={false}>
                    {!isSidebarHidden && (
                        <motion.aside
                            initial={{ width: 0, opacity: 0 }}
                            animate={{ width: 320, opacity: 1 }}
                            exit={{ width: 0, opacity: 0 }}
                            transition={{ duration: 0.3, ease: "easeInOut" }}
                            className="hidden lg:block shrink-0 overflow-hidden"
                        >
                            <div className="w-80 h-full">
                                <CourseSidebar />
                            </div>
                        </motion.aside>
                    )}
                </AnimatePresence>

                {/* Main View */}
                <main className="flex-1 flex flex-col overflow-y-auto bg-muted/5 relative">
                    {/* Focus Mode Toggle Button (Desktop only) */}
                    <div className="hidden lg:block absolute left-4 top-4 z-30">
                        <Button
                            variant="secondary"
                            size="sm"
                            className="bg-background/80 backdrop-blur border text-[10px] h-8 gap-2 font-bold shadow-sm hover:bg-background"
                            onClick={() => setIsSidebarHidden(!isSidebarHidden)}
                        >
                            <Menu className="h-3.5 w-3.5" />
                            {isSidebarHidden ? 'إظهار القائمة' : 'وضع التركيز (إخفاء القائمة)'}
                        </Button>
                    </div>
                    {/* Top Bar for Mobile */}
                    <div className="lg:hidden flex items-center justify-between p-4 bg-background border-b sticky top-0 z-40">
                        <Sheet open={isSheetOpen} onOpenChange={setIsSheetOpen}>
                            <SheetTrigger asChild>
                                <Button variant="ghost" size="icon">
                                    <Menu className="h-5 w-5" />
                                </Button>
                            </SheetTrigger>
                            <SheetContent side="right" className="p-0 w-80">
                                <SheetHeader className="sr-only">
                                    <SheetTitle>قائمة الدروس</SheetTitle>
                                </SheetHeader>
                                <CourseSidebar />
                            </SheetContent>
                        </Sheet>
                        <h1 className="text-sm font-bold truncate">{currentLesson?.title}</h1>
                        <div className="w-9"></div> {/* Spacer */}
                    </div>

                    <div className="max-w-5xl mx-auto w-full p-4 md:p-8 space-y-6">
                        {/* Preview Mode Banner */}
                        {(canPreviewAsBackoffice(profile?.role) || course?.instructor_id === user?.uid) && (
                            <div className="bg-amber-500/10 border border-amber-500/30 text-amber-900 dark:text-amber-200 px-4 py-3 rounded-xl flex items-center justify-between text-xs font-bold font-arabic shadow-sm">
                                <span>
                                    {course?.instructor_id === user?.uid
                                        ? "🔍 أنت في وضع معاينة الكورس بصفتك المدرس (جميع الدروس مفتوحة للمعاينة والتجربة)"
                                        : profile?.role === 'admin'
                                            ? "🔍 أنت في وضع معاينة الكورس بصفتك مسؤول المنصة (أدمن)"
                                            : `🔍 أنت في وضع معاينة الكورس بصفتك ${getRoleLabel(profile?.role)} (للمراجعة فقط)`}
                                </span>
                                <Badge variant="outline" className="border-amber-500/40 text-amber-700 dark:text-amber-300">
                                    وضع المعاينة
                                </Badge>
                            </div>
                        )}

                        {closedByExam && (
                            <div className="bg-background border rounded-xl p-8 md:p-12 text-center space-y-4 shadow-sm">
                                <Lock className="mx-auto h-10 w-10 text-amber-600" />
                                <h2 className="text-2xl font-black">عندك امتحان شغال</h2>
                                <p className="text-muted-foreground">الدروس مقفولة لحد ما تسلّمه، والوقت مش بيقف.</p>
                                <Button
                                    className="h-12 px-8 font-bold"
                                    onClick={() => {
                                        const l = exam!.courseId === id && course?.modules?.flatMap((m: any) => m.lessons || []).find((x: any) => String(x.id) === String(exam!.lessonId))
                                        if (l) setCurrentLesson(l)
                                        else router.push(`/learn/${exam!.courseId}`)
                                    }}
                                >
                                    ارجع للامتحان
                                </Button>
                            </div>
                        )}

                        {/* Content Viewer Section */}
                        {!closedByExam && (currentLesson?.type === 'video' || !currentLesson?.type) && (
                            <div className="space-y-6">
                                <SecureVideoPlayer
                                    key={`${id}_${currentLesson?.id}`}
                                    courseId={course.id}
                                    lessonId={currentLesson?.id}
                                    userEmail={profile?.email || user?.email}
                                    studentId={profile?.student_id || profile?.studentId || user?.uid}
                                    questionCount={currentLesson?.video_questions_count || 0}
                                />
                                {currentLesson?.description && (
                                    <div className="bg-background border rounded-2xl p-6 shadow-sm space-y-3 font-arabic animate-in fade-in-50 duration-300">
                                        <div className="flex items-center gap-2 text-sm font-bold text-primary">
                                            <Video className="h-4 w-4" />
                                            <span>وصف وملاحظات المحاضرة:</span>
                                        </div>
                                        <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-wrap bg-muted/20 p-4 rounded-xl border border-muted/50">
                                            {currentLesson.description}
                                        </p>
                                    </div>
                                )}
                            </div>
                        )}

                        {!closedByExam && currentLesson?.type === 'file' && (
                            <SecurePdfViewer
                                courseId={String(id)}
                                fileUrl={fileMediaUrl || currentLesson.url || ""}
                                title={currentLesson.title}
                                description={currentLesson.description}
                                instructorName={course?.instructor_name || "معلم المادة"}
                                studentName={profile?.full_name || profile?.name}
                                studentEmail={profile?.email || user?.email}
                                studentId={profile?.student_id || profile?.studentId || user?.uid}
                            />
                        )}

                        {!closedByExam && currentLesson?.type === 'assignment' && (
                            <div className="bg-background border rounded-xl p-8 md:p-12 space-y-8 shadow-sm min-h-[400px]">
                                <div className="flex items-center gap-4">
                                    <div className="h-14 w-14 bg-primary/10 text-primary rounded-xl flex items-center justify-center">
                                        <ClipboardList className="h-7 w-7" />
                                    </div>
                                    <div>
                                        <h2 className="text-2xl font-bold">{currentLesson.title}</h2>
                                        <Badge variant="outline" className="mt-1">واجب منزلي</Badge>
                                    </div>
                                </div>
                                <div className="space-y-4">
                                    <h3 className="font-bold text-lg">تعليمات الواجب:</h3>
                                    <div className="bg-muted/30 p-6 rounded-lg text-sm leading-relaxed whitespace-pre-wrap">
                                        {currentLesson.instructions || "لا توجد تعليمات إضافية لهذا الواجب."}
                                    </div>
                                </div>

                                {currentLesson.questions_count > 0 ? (
                                    <div className="pt-4">
                                        <InternalExam
                                            courseId={id as string}
                                            lessonId={currentLesson.id}
                                            examData={{
                                                title: "واجب: " + currentLesson.title,
                                                description: currentLesson.instructions || "",
                                                duration: "60", // Default 60 mins for assignments
                                                questionCount: currentLesson.questions_count
                                            }}
                                            type="assignment"
                                            initialSubmission={latestSubmission(currentLesson.id)}
                                            onComplete={async (score) => {
                                                await handleLessonComplete(currentLesson.id)
                                                // Refresh submissions in LearnPage
                                                async function fetchNewSubs() {
                                                    const subsQ = query(
                                                        collection(db, "submissions"),
                                                        where("student_id", "==", user.uid),
                                                        where("course_id", "==", id)
                                                    )
                                                    const subsSnap = await getDocs(subsQ)
                                                    setSubmissions(subsSnap.docs.map(doc => doc.data()))
                                                }
                                                fetchNewSubs()
                                            }}
                                        />
                                    </div>
                                ) : (
                                    <div className="pt-4 flex flex-col md:flex-row gap-4">
                                        <Button className="flex-1 h-12 text-lg">رفع الحل (قريباً)</Button>
                                        <Button variant="outline" className="flex-1 h-12 text-lg">تواصل مع المدرس</Button>
                                    </div>
                                )}
                            </div>
                        )}

                        {!closedByExam && currentLesson?.type === 'exam' && (
                            <InternalExam
                                courseId={course.id}
                                lessonId={currentLesson.id}
                                examData={{
                                    title: currentLesson.title,
                                    description: currentLesson.description || "اختبار تقييمي للمستوى",
                                    duration: currentLesson.duration || "60",
                                    questionCount: currentLesson.questions_count || 0
                                }}
                                type="exam"
                                initialSubmission={latestSubmission(currentLesson.id)}
                                onComplete={(score) => {
                                    handleLessonComplete(currentLesson.id)
                                    // Refresh submissions to unlock next
                                    const fetchNewSubs = async () => {
                                        const submissionsQ = query(
                                            collection(db, "submissions"),
                                            where("student_id", "==", user.uid),
                                            where("course_id", "==", course.id)
                                        )
                                        const subsSnap = await getDocs(submissionsQ)
                                        setSubmissions(subsSnap.docs.map(doc => doc.data()))
                                    }
                                    fetchNewSubs()
                                }}
                            />
                        )}

                        {/* Lesson Info */}
                        <div className={closedByExam ? "hidden" : "bg-background border rounded-xl p-6 md:p-8 space-y-6 shadow-sm"}>
                            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                                <div className="space-y-1">
                                    <h1 className="text-2xl font-bold">{currentLesson?.title}</h1>
                                    <p className="text-muted-foreground text-sm">من وحدة: {course?.modules?.find((m: any) => m.lessons.some((l: any) => l.id === currentLesson?.id))?.title}</p>
                                </div>
                                <Button
                                    className="gap-2"
                                    onClick={() => handleLessonComplete(currentLesson?.id)}
                                >
                                    <CheckCircle2 className="h-4 w-4" />
                                    إكمال ومتابعة
                                </Button>
                            </div>


                            {/* Assignments Section */}
                            {currentLesson?.assignments?.length > 0 && (
                                <div className="space-y-4 pt-4 border-t">
                                    <h3 className="font-bold flex items-center gap-2 text-primary">
                                        <ClipboardList className="h-4 w-4" />
                                        الواجبات المطلوبة
                                    </h3>
                                    <div className="grid gap-3">
                                        {currentLesson.assignments.map((asgn: any) => (
                                            <div key={asgn.id} className="flex items-center justify-between p-4 bg-muted/20 rounded-lg border border-primary/10">
                                                <div className="flex items-center gap-3">
                                                    <div className="h-8 w-8 bg-primary/10 text-primary rounded-full flex items-center justify-center font-bold text-xs italic">W</div>
                                                    <span className="font-medium">{asgn.title}</span>
                                                </div>
                                                <Button size="sm" variant="outline">بدء الواجب</Button>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Exams Section */}
                            {currentLesson?.exams?.length > 0 && (
                                <div className="space-y-4 pt-4 border-t">
                                    <h3 className="font-bold flex items-center gap-2 text-destructive">
                                        <HelpCircle className="h-4 w-4" />
                                        الامتحانات الشاملة
                                    </h3>
                                    <div className="grid gap-3">
                                        {currentLesson.exams.map((exam: any) => (
                                            <div key={exam.id} className="flex items-center justify-between p-4 bg-red-500/5 rounded-lg border border-red-500/10">
                                                <div className="flex items-center gap-3">
                                                    <div className="h-8 w-8 bg-red-500/10 text-red-600 rounded-full flex items-center justify-center font-bold text-xs italic">E</div>
                                                    <div>
                                                        <p className="font-medium">{exam.title}</p>
                                                        <p className="text-[10px] text-muted-foreground font-arabic">المدة: {exam.duration || 60} دقيقة</p>
                                                    </div>
                                                </div>
                                                <Button size="sm" variant="destructive" className="font-bold">دخول الامتحان</Button>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            <div className="flex gap-4 pt-4 border-t">
                                <Button
                                    variant="outline"
                                    className="flex-1 gap-2"
                                    onClick={() => {
                                        const flatLessons = course?.modules?.flatMap((m: any) => m.lessons) || []
                                        const currentIndex = flatLessons.findIndex((l: any) => l.id === currentLesson?.id)
                                        if (currentIndex > 0) {
                                            setCurrentLesson(flatLessons[currentIndex - 1])
                                            window.scrollTo({ top: 0, behavior: 'smooth' })
                                        }
                                    }}
                                    disabled={!course?.modules?.flatMap((m: any) => m.lessons).findIndex((l: any) => l.id === currentLesson?.id)}
                                >
                                    <ChevronRight className="h-4 w-4" />
                                    الدرس السابق
                                </Button>
                                <Button
                                    variant="outline"
                                    className="flex-1 gap-2 bg-primary/5 border-primary/20 hover:bg-primary/10"
                                    onClick={async () => {
                                        const flatLessons = course?.modules?.flatMap((m: any) => m.lessons) || []
                                        const currentIndex = flatLessons.findIndex((l: any) => l.id === currentLesson?.id)

                                        // Auto-complete current lesson if it's not an assessment (to avoid scoring issues here)
                                        if (currentLesson?.type !== 'exam' && currentLesson?.type !== 'assignment') {
                                            await handleLessonComplete(currentLesson?.id)
                                        }

                                        if (currentIndex < flatLessons.length - 1) {
                                            const nextLesson = flatLessons[currentIndex + 1]
                                            if (isLessonLocked(nextLesson)) {
                                                toast.error("هذا الدرس مغلق. يرجى إكمال الاختبارات/الواجبات السابقة أولاً.")
                                                return
                                            }
                                            setCurrentLesson(nextLesson)
                                            window.scrollTo({ top: 0, behavior: 'smooth' })
                                        }
                                    }}
                                    disabled={course?.modules?.flatMap((m: any) => m.lessons).findIndex((l: any) => l.id === currentLesson?.id) === (course?.modules?.flatMap((m: any) => m.lessons).length - 1)}
                                >
                                    الدرس التالي (إكمال ومتابعة)
                                    <ChevronLeft className="h-4 w-4" />
                                </Button>
                            </div>
                        </div>
                    </div>
                </main>
            </div>
        </div>
    )
}
