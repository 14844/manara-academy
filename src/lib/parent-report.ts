import { courseLessons, courseProgress } from "@/lib/course-progress"
import { dateMs } from "@/lib/utils"

/** What a parent sees. Built fresh on every visit, so there is nothing to schedule or send daily. */
export interface ReportItem {
    kind: "lesson" | "exam" | "assignment"
    title: string
    course: string
    /** null = waiting for the teacher's grading; undefined = not graded work */
    score?: number | null
}
export interface ParentReport {
    today: string
    courses: { title: string; paused: boolean; done: number; total: number; percent: number; todo: string[] }[]
    /** last 14 days with activity, newest first; date is YYYY-MM-DD in Cairo */
    days: { date: string; items: ReportItem[] }[]
    grades: { title: string; course: string; kind: "exam" | "assignment"; score: number | null; date: string }[]
}

const DAY = 24 * 60 * 60 * 1000
const cairo = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit" })
export const cairoDay = (ms: number) => cairo.format(new Date(ms))

const isTask = (l: any) => l?.type === "exam" || l?.type === "assignment"
const taskName = (kind: string) => (kind === "assignment" ? "واجب" : "امتحان")

/** Enrollments a parent may follow. Removed and refunded students drop out, so their link goes quiet by itself. */
export const isFollowable = (enrollment: any) => !["suspended", "refunded", "cancelled"].includes(enrollment?.status)

export function buildParentReport(enrollments: any[], courseById: Map<string, any>, submissions: any[], now = Date.now()): ParentReport {
    const since = now - 13 * DAY
    const firstDay = cairoDay(since)
    const byDay = new Map<string, { at: number; item: ReportItem }[]>()
    const add = (at: number, item: ReportItem) => {
        const day = at ? cairoDay(at) : ""
        if (!day || day < firstDay) return
        byDay.set(day, [...(byDay.get(day) || []), { at, item }])
    }
    const courses: ParentReport["courses"] = []
    const grades: (ParentReport["grades"][number] & { at: number })[] = []

    for (const e of enrollments) {
        const course = courseById.get(e.course_id)
        if (!course) continue
        const title = course.title || "كورس"
        const lessons = courseLessons(course)
        const byId = new Map(lessons.map((l) => [String(l.id), l]))
        const subs = submissions.filter((s) => s.course_id === e.course_id)
        const submitted = new Set(subs.map((s) => String(s.lesson_id)))

        courses.push({
            title,
            paused: e.status === "on_hold",
            ...courseProgress(course, e.completed_lessons),
            // by submission, not by the "finished" button, which a student can press without solving
            todo: lessons.filter((l) => isTask(l) && (l.questions_count ?? l.questions?.length ?? 0) > 0 && !submitted.has(String(l.id))).map((l) => l.title || taskName(l.type)),
        })

        for (const [id, at] of Object.entries(e.completed_at || {})) {
            const lesson = byId.get(id)
            // exams and homework are listed from their submission, with the grade
            if (lesson && !isTask(lesson)) add(dateMs(at), { kind: "lesson", title: lesson.title || "درس", course: title })
        }

        const latest = new Map<string, any>()
        for (const s of subs) {
            const kind = s.type === "assignment" ? "assignment" : "exam"
            const name = byId.get(String(s.lesson_id))?.title || taskName(kind)
            const score = s.needs_grading ? null : Number(s.score) || 0
            const at = dateMs(s.submitted_at)
            add(at, { kind, title: name, course: title, score })
            const prev = latest.get(String(s.lesson_id))
            if (!prev || (s.attempt || 1) > prev.attempt) latest.set(String(s.lesson_id), { attempt: s.attempt || 1, row: { title: name, course: title, kind, score, date: at ? cairoDay(at) : "", at } })
        }
        latest.forEach((v) => grades.push(v.row))
    }

    return {
        today: cairoDay(now),
        courses,
        days: [...byDay.entries()]
            .sort(([a], [b]) => (a < b ? 1 : -1))
            .map(([date, rows]) => ({ date, items: rows.sort((a, b) => b.at - a.at).map((r) => r.item) })),
        grades: grades.sort((a, b) => b.at - a.at).map(({ at: _at, ...g }) => g),
    }
}

/** One or two lines for the weekly WhatsApp message (last 7 days). */
export function weeklySummary(report: ParentReport, now = Date.now()): string {
    const from = cairoDay(now - 6 * DAY)
    const items = report.days.filter((d) => d.date >= from).flatMap((d) => d.items)
    const lessons = items.filter((i) => i.kind === "lesson").length
    // newest first, so a repeated exam keeps its latest grade
    const tasks = items.filter((i, k) => i.kind !== "lesson" && items.findIndex((x) => x.kind === i.kind && x.title === i.title) === k)
    const todo = report.courses.reduce((n, c) => n + c.todo.length, 0)
    const lines = [
        `دروس خلّصها: ${lessons}`,
        ...tasks.slice(0, 5).map((t) => `${t.title}: ${t.score === null ? "مستني التصحيح" : `${t.score}%`}`),
        ...(todo > 0 ? [`امتحانات وواجبات لسه ما اتسلمتش: ${todo}`] : []),
    ]
    return items.length === 0 ? `مفيش نشاط متسجل الأسبوع ده.${todo > 0 ? `\n${lines[lines.length - 1]}` : ""}` : lines.join("\n")
}

/** Egyptian mobile as wa.me digits, or "" when it is not a usable number. */
export function waNumber(phone: unknown): string {
    const d = String(phone || "").replace(/\D/g, "").replace(/^00/, "")
    if (/^01\d{9}$/.test(d)) return `2${d}`
    return /^201\d{9}$/.test(d) ? d : ""
}
