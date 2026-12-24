"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { onAuthStateChanged } from "firebase/auth"
import { collection, getDocs, query, where } from "firebase/firestore"
import { BarChart3, Check, Copy, ExternalLink, Loader2, MessageCircle, PencilLine, Search } from "lucide-react"
import { toast } from "sonner"
import { AnalyticsSkeleton } from "@/components/skeletons"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Progress } from "@/components/ui/progress"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { auth, db } from "@/lib/firebase/config"
import { isFollowable, waNumber } from "@/lib/parent-report"
import { cheapestPlanWith } from "@/lib/plans"
import { dateMs } from "@/lib/utils"

type ParentLink = { token: string; sent_at: string | null; note: string; weekly?: string | null }
const WEEK = 7 * 24 * 60 * 60 * 1000

export default function InstructorReportsPage() {
    const router = useRouter()
    const [loading, setLoading] = useState(true)
    const [courses, setCourses] = useState<any[]>([])
    const [courseId, setCourseId] = useState("")
    const [students, setStudents] = useState<any[]>([])
    const [links, setLinks] = useState<Record<string, ParentLink>>({})
    const [weeklyAllowed, setWeeklyAllowed] = useState(false)
    const [listState, setListState] = useState<"loading" | "ready" | "error">("loading")
    const [search, setSearch] = useState("")
    const [onlyDue, setOnlyDue] = useState(false)
    const [noteFor, setNoteFor] = useState<any>(null)
    const [note, setNote] = useState("")
    const [busy, setBusy] = useState(false)

    useEffect(
        () =>
            onAuthStateChanged(auth, async (user) => {
                if (!user) return router.push("/login")
                try {
                    const snap = await getDocs(query(collection(db, "courses"), where("instructor_id", "==", user.uid)))
                    const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
                    setCourses(list)
                    setCourseId(list[0]?.id || "")
                } catch {
                    toast.error("الكورسات ما حمّلتش، حدّث الصفحة")
                } finally {
                    setLoading(false)
                }
            }),
        [router],
    )

    const loadStudents = useCallback(async (id: string, isCurrent: () => boolean = () => true) => {
        setListState("loading")
        try {
            const [a, b] = await Promise.all([
                fetch(`/api/instructor/reports/students?courseId=${id}`),
                fetch("/api/instructor/reports/links", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ courseId: id }) }),
            ])
            if (!a.ok || !b.ok) throw new Error()
            const [s, l] = await Promise.all([a.json(), b.json()])
            if (!isCurrent()) return
            setStudents((s.students || []).filter(isFollowable))
            setLinks(l.links || {})
            setWeeklyAllowed(l.weeklyAllowed === true)
            setListState("ready")
        } catch {
            if (isCurrent()) setListState("error")
        }
    }, [])
    useEffect(() => {
        if (!courseId) return
        let current = true
        loadStudents(courseId, () => current)
        return () => {
            current = false
        }
    }, [courseId, loadStudents])

    const patch = async (studentId: string, body: Record<string, unknown>) => {
        const res = await fetch("/api/instructor/reports/links", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ studentId, ...body }) })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(data.error || "حصل خطأ، جرّب تاني")
        setLinks((prev) => ({ ...prev, [studentId]: { ...prev[studentId], ...data.link } }))
    }

    const isDue = (id: string) => Date.now() - dateMs(links[id]?.sent_at) > WEEK
    const shown = useMemo(() => {
        const q = search.trim().toLowerCase()
        return students.filter((s) => (!q || String(s.name).toLowerCase().includes(q)) && (!onlyDue || isDue(s.id)))
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [students, search, onlyDue, links])
    const dueCount = students.filter((s) => isDue(s.id)).length

    const urlOf = (id: string) => `${window.location.origin}/report/${links[id]?.token}`
    const messageFor = (s: any) => {
        const link = links[s.id]
        const course = courses.find((c) => c.id === courseId)?.title || ""
        return link?.weekly
            ? `السلام عليكم، ملخص أسبوع ${s.name} في ${course}:\n${link.weekly}\n\nالتفاصيل يوم بيوم:\n${urlOf(s.id)}`
            : `السلام عليكم، ده لينك متابعة ${s.name} في ${course}. هتلاقي فيه اللي بيعمله كل يوم ودرجاته، وبيتحدّث لوحده. احتفظ بيه وافتحه في أي وقت:\n${urlOf(s.id)}`
    }

    const copy = async (id: string) => {
        try {
            await navigator.clipboard.writeText(urlOf(id))
            toast.success("اللينك اتنسخ")
        } catch {
            toast.error("المتصفح منع النسخ. افتح الصفحة وانسخ اللينك من فوق")
        }
    }

    const saveNote = async () => {
        setBusy(true)
        try {
            await patch(noteFor.id, { action: "note", note })
            toast.success(note.trim() ? "الملاحظة ظهرت في صفحة ولي الأمر" : "الملاحظة اتشالت")
            setNoteFor(null)
        } catch (e: any) {
            toast.error(e.message)
        } finally {
            setBusy(false)
        }
    }
    const rotate = async () => {
        if (!window.confirm("اللينك القديم هيقف فوراً، وهتحتاج تبعت الجديد لولي الأمر. تغيّره؟")) return
        setBusy(true)
        try {
            await patch(noteFor.id, { action: "rotate" })
            toast.success("اللينك اتغيّر. ابعته لولي الأمر من جديد")
            setNoteFor(null)
        } catch (e: any) {
            toast.error(e.message)
        } finally {
            setBusy(false)
        }
    }

    if (loading) return <AnalyticsSkeleton />

    return (
        <div className="space-y-6 pb-16 font-arabic">
            <div>
                <h1 className="text-2xl font-bold sm:text-3xl">متابعة أولياء الأمور</h1>
                <p className="mt-1 max-w-2xl leading-relaxed text-muted-foreground">ابعت اللينك لولي الأمر مرة واحدة، وهو يفتحه أي يوم يشوف ابنه عمل إيه. الصفحة بتتحدّث لوحدها.</p>
            </div>

            {courses.length === 0 ? (
                <div className="rounded-2xl bg-muted/40 p-10 text-center">
                    <p className="font-bold">لسه معندكش كورسات</p>
                    <Button className="mt-4" asChild>
                        <Link href="/instructor/courses/new">أنشئ أول كورس</Link>
                    </Button>
                </div>
            ) : (
                <>
                    <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                        <Select value={courseId} onValueChange={setCourseId}>
                            <SelectTrigger className="h-11 w-full sm:w-64" aria-label="الكورس">
                                <SelectValue placeholder="اختار الكورس" />
                            </SelectTrigger>
                            <SelectContent className="font-arabic">
                                {courses.map((c) => (
                                    <SelectItem key={c.id} value={c.id}>
                                        {c.title}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        <div className="relative w-full sm:w-64">
                            <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                            <Input className="h-11 pr-10" placeholder="دوّر باسم الطالب" aria-label="دوّر باسم الطالب" value={search} onChange={(e) => setSearch(e.target.value)} />
                        </div>
                        {weeklyAllowed && (
                            <Button variant={onlyDue ? "default" : "secondary"} className="h-11" aria-pressed={onlyDue} onClick={() => setOnlyDue(!onlyDue)}>
                                مستنيين رسالة الأسبوع ({dueCount})
                            </Button>
                        )}
                        <Button variant="ghost" className="h-11 gap-2 sm:mr-auto" asChild>
                            <Link href={`/instructor/reports/class/${courseId}`}>
                                <BarChart3 className="h-4 w-4" aria-hidden /> تقرير الفصل كله
                            </Link>
                        </Button>
                    </div>

                    {listState === "loading" ? (
                        <div className="flex justify-center py-20">
                            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="بنحمّل الطلاب" />
                        </div>
                    ) : listState === "error" ? (
                        <div className="rounded-2xl bg-muted/40 p-10 text-center">
                            <p className="font-bold">الطلاب ما حمّلوش</p>
                            <Button className="mt-4" onClick={() => loadStudents(courseId)}>
                                جرّب تاني
                            </Button>
                        </div>
                    ) : shown.length === 0 ? (
                        <p className="rounded-2xl bg-muted/40 p-10 text-center text-muted-foreground">
                            {students.length === 0 ? "لسه مفيش طلاب في الكورس ده." : onlyDue ? "كل أولياء الأمور وصلتهم رسالة الأسبوع." : "مفيش طالب بالاسم ده."}
                        </p>
                    ) : (
                        <ul className="divide-y rounded-2xl bg-card shadow-sm">
                            {shown.map((s) => {
                                const link = links[s.id]
                                const phone = waNumber(s.parentPhone)
                                const sent = dateMs(link?.sent_at)
                                return (
                                    <li key={s.id} className="flex flex-col gap-4 p-4 sm:p-5 lg:flex-row lg:items-center">
                                        <div className="min-w-0 flex-1">
                                            <p className="break-words font-bold">{s.name}</p>
                                            <div className="mt-2 flex max-w-xs items-center gap-3">
                                                <Progress value={s.progress} className="h-1.5 flex-1" aria-label="التقدم" />
                                                <span className="text-xs tabular-nums text-muted-foreground">
                                                    {s.completedLessons} من {s.totalLessons}
                                                </span>
                                            </div>
                                            <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
                                                {sent ? (
                                                    <>
                                                        <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden /> آخر مرة فتحت واتساب ليه: {new Date(sent).toLocaleDateString("ar-EG", { day: "numeric", month: "long" })}
                                                    </>
                                                ) : phone ? (
                                                    "لسه ما اتبعتلوش"
                                                ) : (
                                                    "رقم ولي الأمر مش متسجل أو غلط. انسخ اللينك وابعته بنفسك"
                                                )}
                                            </p>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-2">
                                            {phone && link && (
                                                <Button className="h-11 flex-1 gap-2 bg-emerald-600 text-white hover:bg-emerald-700 sm:flex-none" asChild>
                                                    <a
                                                        href={`https://wa.me/${phone}?text=${encodeURIComponent(messageFor(s))}`}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        onClick={() => patch(s.id, { action: "sent" }).catch(() => {})}
                                                    >
                                                        <MessageCircle className="h-4 w-4" aria-hidden />
                                                        {link.weekly ? "ابعت ملخص الأسبوع" : "ابعت لولي الأمر"}
                                                    </a>
                                                </Button>
                                            )}
                                            <Button variant="ghost" size="icon" className="h-11 w-11" onClick={() => copy(s.id)} disabled={!link} aria-label={`انسخ لينك ${s.name}`} title="انسخ اللينك">
                                                <Copy className="h-4 w-4" />
                                            </Button>
                                            <Button variant="ghost" size="icon" className="h-11 w-11" asChild>
                                                <a href={link ? `/report/${link.token}` : undefined} target="_blank" rel="noopener noreferrer" aria-label={`افتح صفحة متابعة ${s.name}`} title="شوف الصفحة">
                                                    <ExternalLink className="h-4 w-4" />
                                                </a>
                                            </Button>
                                            <Button
                                                variant="ghost"
                                                className="h-11 gap-2"
                                                disabled={!link}
                                                onClick={() => {
                                                    setNoteFor(s)
                                                    setNote(link?.note || "")
                                                }}
                                            >
                                                <PencilLine className="h-4 w-4" aria-hidden /> {link?.note ? "عدّل الملاحظة" : "ملاحظة"}
                                            </Button>
                                        </div>
                                    </li>
                                )
                            })}
                        </ul>
                    )}

                    {!weeklyAllowed && listState === "ready" && students.length > 0 && (
                        <p className="text-sm text-muted-foreground">
                            عايز ملخص الأسبوع يتكتب لوحده في الرسالة؟ متاح في{" "}
                            <Link href="/instructor/plan" className="font-bold text-foreground underline underline-offset-4">
                                باقة {cheapestPlanWith("autoParentReports").name}
                            </Link>
                            .
                        </p>
                    )}
                </>
            )}

            <Dialog open={!!noteFor} onOpenChange={(o) => !o && !busy && setNoteFor(null)}>
                <DialogContent className="font-arabic" dir="rtl">
                    <DialogHeader className="text-right sm:text-right">
                        <DialogTitle>ملاحظة لولي أمر {noteFor?.name}</DialogTitle>
                        <DialogDescription>هتظهر فوق في صفحة المتابعة لحد ما تغيّرها أو تمسحها.</DialogDescription>
                    </DialogHeader>
                    <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={4} aria-label="الملاحظة" placeholder="مثلاً: مستواه اتحسن، محتاج يراجع الباب التالت" />
                    <DialogFooter className="gap-2 sm:justify-between">
                        <Button onClick={saveNote} disabled={busy}>
                            {busy && <Loader2 className="h-4 w-4 animate-spin" />} حفظ الملاحظة
                        </Button>
                        <Button variant="ghost" className="text-muted-foreground" onClick={rotate} disabled={busy}>
                            اللينك وصل لحد غلط؟ غيّره
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    )
}
