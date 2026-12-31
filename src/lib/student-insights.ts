import { courseLessons, courseProgress } from "@/lib/course-progress"
import { plainText, richFilled } from "@/lib/rich-text"

/**
 * Everything a teacher sees about ONE student's level, worked out from what is already stored.
 * Pure: no database here. The answer keys come in, only right / wrong goes out.
 * Rules of thumb: a weakness is said only with enough questions behind it (MIN_Q), pending essays are never counted
 * as zero, retakes count once (the latest), and cheating notes say what happened, not what we guess.
 */
const MIN_Q = 3
const WEAK = 60
const STRONG = 80
const DAY = 86_400_000

export type NoteTone = "bad" | "warn" | "good"
export type Note = { id: string; tone: NoteTone; kind: "level" | "honesty" | "watch"; title: string; detail: string }
export type Bar = { id: string; label: string; sub?: string; percent: number; count: number }
export type QuestionResult = { n: number; type: "mcq" | "essay"; text: string; points: number; earned: number | null; blank: boolean }
export type ExamDetail = { minutes: number | null; allowed: number | null; timeout: boolean; questions: QuestionResult[]; events: { tone: "bad" | "warn"; text: string }[] }
export type WatchLesson = { id: string; title: string; percent: number | null; minutes: number; last_at: number | null; completed: boolean; wrong: number }
export type Insights = {
    level: { score: number | null; label: string; parts: { label: string; value: number }[] }
    notes: Note[]
    types: Bar[]
    units: Bar[]
    exams: Record<string, ExamDetail>
    watch: { percent: number | null; opened: number; total: number; courses: { id: string; title: string; lessons: WatchLesson[] }[] }
}

type Input = {
    courses: any[]
    /** course id → lesson id → question id → right option */
    keys: Record<string, Record<string, Record<string, number>>>
    enrollments: any[]
    submissions: any[]
    watch: any[]
    videoQuestions: any[]
    now: number
}

const ms = (v: any) => (typeof v === "number" ? v : typeof v?.toMillis === "function" ? v.toMillis() : v ? Date.parse(String(v)) || 0 : 0)
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0)
const mean = (l: number[]) => (l.length ? Math.round(l.reduce((a, b) => a + b, 0) / l.length) : null)
const times = (n: number) => (n === 1 ? "مرة واحدة" : n === 2 ? "مرتين" : n <= 10 ? `${n} مرات` : `${n} مرة`)
const exam = (n: number) => (n === 1 ? "سؤال واحد" : n === 2 ? "سؤالين" : n <= 10 ? `${n} أسئلة` : `${n} سؤال`)
const isVideo = (l: any) => l.type === "video" || !l.type

export function levelLabel(score: number | null) {
    if (score === null) return "لسه بدري نحكم"
    return score >= 85 ? "ممتاز" : score >= 70 ? "كويس" : score >= 50 ? "محتاج متابعة" : "محتاج مساعدة"
}

export function buildInsights({ courses, keys, enrollments, submissions, watch, videoQuestions, now }: Input): Insights {
    const byCourse = new Map(courses.map((c) => [c.id, c]))
    const enr = enrollments.filter((e) => byCourse.has(e.course_id))
    const subs = submissions.filter((s) => byCourse.has(s.course_id)).sort((a, b) => ms(a.submitted_at) - ms(b.submitted_at))
    const where = new Map<string, { lesson: any; unit: any; course: any }>()
    for (const c of courses) for (const m of c.modules || []) for (const l of m?.lessons || []) if (l) where.set(`${c.id}_${l.id}`, { lesson: l, unit: m, course: c })

    // retakes: only the latest attempt says what the student knows now
    const latest = new Map<string, any>()
    for (const s of subs) {
        const k = `${s.course_id}_${s.lesson_id}`
        if (!latest.has(k) || (s.attempt || 1) >= (latest.get(k).attempt || 1)) latest.set(k, s)
    }

    const tally = () => ({ got: 0, of: 0, n: 0 })
    const types = { mcq: tally(), essay: tally() }
    const units = new Map<string, ReturnType<typeof tally> & { label: string; sub: string }>()
    const exams: Record<string, ExamDetail> = {}
    const seen = { questions: 0, blank: 0 }
    const honesty = { blocked: 0, script: 0, notTyped: [] as string[], devtools: 0, left: 0, closed: 0, timeouts: 0 }

    for (const s of subs) {
        const at = where.get(`${s.course_id}_${s.lesson_id}`)
        const title = at?.lesson?.title || "امتحان اتمسح"
        const current = latest.get(`${s.course_id}_${s.lesson_id}`) === s
        const key = keys[s.course_id]?.[String(s.lesson_id)] || {}
        const questions: QuestionResult[] = []
        ;(at?.lesson?.questions || []).forEach((q: any, i: number) => {
            const points = Number(q.points) || 1
            const essay = q.type === "essay"
            const answer = s.answers?.[q.id]
            const blank = essay ? !richFilled(answer) && !s.answer_images?.[q.id]?.length : answer === undefined || answer === null
            let earned: number | null = null
            if (essay) {
                if (!s.needs_grading && typeof s.grading_details?.[q.id] === "number") earned = s.grading_details[q.id]
            } else {
                const right = key[String(q.id)] ?? q.correctAnswer
                if (right !== undefined) earned = answer === right ? points : 0
            }
            questions.push({ n: i + 1, type: essay ? "essay" : "mcq", text: plainText(String(q.text || "")).trim().slice(0, 140) || (essay ? "سؤال مقالي" : "سؤال بصورة"), points, earned, blank })
            if (!current) return
            seen.questions += 1
            if (blank) seen.blank += 1
            if (earned === null) return
            const unitKey = `${s.course_id}_${at!.unit.id ?? at!.unit.title}`
            if (!units.has(unitKey)) units.set(unitKey, { ...tally(), label: at!.unit.title || "وحدة", sub: at!.course.title || "" })
            for (const t of [types[essay ? "essay" : "mcq"], units.get(unitKey)!]) {
                t.got += earned
                t.of += points
                t.n += 1
            }
        })

        // ---- what happened inside the exam ----
        const events: ExamDetail["events"] = []
        const flags: any[] = Object.values(s.suspicious_paste || {})
        const blocked = flags.reduce((a, f) => a + (f.blocked_pastes || 0), 0)
        const script = flags.reduce((a, f) => a + (f.script || 0), 0)
        const notTyped = flags.filter((f) => f.typed_too_little || f.jumps).length
        if (notTyped) events.push({ tone: "bad", text: `${notTyped === 1 ? "إجابة مقالية ظهرت" : `${notTyped} إجابات مقالية ظهرت`} من غير كتابة طبيعية على الكيبورد` })
        if (script) events.push({ tone: "bad", text: `حاول يكتب الإجابة بكود ${times(script)}، واتمنع` })
        if (s.devtools) events.push({ tone: "warn", text: `حاول يفتح أدوات المطور ${times(s.devtools)}` })
        if (blocked) events.push({ tone: "warn", text: `حاول يلصق إجابة ${times(blocked)}، واتمنع` })
        if (s.end_reason === "tabs") events.push({ tone: "warn", text: "الامتحان اتقفل لأنه خرج من الصفحة 3 مرات" })
        else if (s.tab_switches) events.push({ tone: "warn", text: `خرج من صفحة الامتحان ${times(s.tab_switches)}` })
        honesty.blocked += blocked
        honesty.script += script
        honesty.devtools += s.devtools || 0
        honesty.left += s.tab_switches || 0
        if (s.end_reason === "tabs") honesty.closed += 1
        if (notTyped) honesty.notTyped.push(title)
        if (current && s.end_reason === "timeout") honesty.timeouts += 1

        const start = ms(s.started_at)
        const end = ms(s.submitted_at)
        exams[s.id] = {
            minutes: start && end > start ? Math.max(1, Math.round((end - start) / 60_000)) : null,
            allowed: at ? parseInt(at.lesson.duration) || null : null,
            timeout: s.end_reason === "timeout",
            questions,
            events,
        }
    }

    // ---- grades over time (graded exams only) ----
    const graded = [...latest.values()].filter((s) => !s.needs_grading).sort((a, b) => ms(a.submitted_at) - ms(b.submitted_at))
    const scores = graded.map((s) => Number(s.score) || 0)
    const avg = mean(scores)
    const trend = scores.length >= 4 ? mean(scores.slice(-2))! - mean(scores.slice(0, -2))! : null

    // ---- videos ----
    const w = new Map(watch.map((d) => [`${d.course_id}_${d.lesson_id}`, d]))
    const vq = new Map(videoQuestions.map((d) => [`${d.course_id}_${d.lesson_id}`, d]))
    const skipped: string[] = []
    const watchCourses = enr.map((e) => {
        const c = byCourse.get(e.course_id)
        const done = new Set((e.completed_lessons || []).map(String))
        const lessons: WatchLesson[] = courseLessons(c).filter(isVideo).map((l) => {
            const d = w.get(`${c.id}_${l.id}`)
            const wrong = Object.values(vq.get(`${c.id}_${l.id}`)?.wrong || {}).reduce((a: number, b) => a + (Number(b) || 0), 0) as number
            const completed = done.has(String(l.id))
            if (d && completed && d.percent < 50) skipped.push(l.title)
            return { id: String(l.id), title: l.title || "درس", percent: d ? d.percent : null, minutes: d ? Math.round(d.seconds / 60) : 0, last_at: d?.last_at || null, completed, wrong }
        })
        return { id: c.id, title: c.title || "كورس", lessons }
    }).filter((c) => c.lessons.length)
    const all = watchCourses.flatMap((c) => c.lessons)
    const opened = all.filter((l) => l.percent !== null)
    const watched = mean(opened.map((l) => l.percent!))

    // ---- level: grades weigh most; a part with no data yet is left out ----
    const completion = mean(enr.map((e) => courseProgress(byCourse.get(e.course_id), e.completed_lessons).percent))
    const parts: { label: string; value: number; weight: number }[] = []
    if (avg !== null) parts.push({ label: "الدرجات", value: avg, weight: 60 })
    if (watched !== null) parts.push({ label: "مشاهدة الفيديوهات", value: watched, weight: 20 })
    if (completion !== null) parts.push({ label: "إكمال الكورس", value: completion, weight: 20 })
    const score = avg === null ? null : Math.round(parts.reduce((a, p) => a + p.value * p.weight, 0) / parts.reduce((a, p) => a + p.weight, 0))

    const typeBars: Bar[] = (["mcq", "essay"] as const).filter((k) => types[k].n).map((k) => ({ id: k, label: k === "mcq" ? "الاختياري" : "المقالي", percent: pct(types[k].got, types[k].of), count: types[k].n }))
    const unitBars: Bar[] = [...units.entries()].map(([id, u]) => ({ id, label: u.label, sub: u.sub, percent: pct(u.got, u.of), count: u.n })).sort((a, b) => a.percent - b.percent)

    // ---- notes, most important first ----
    const notes: Note[] = []
    const add = (tone: NoteTone, kind: Note["kind"], id: string, title: string, detail: string) => notes.push({ id, tone, kind, title, detail })
    if (honesty.notTyped.length) add("bad", "honesty", "not-typed", "إجابة غالباً مش مكتوبة بإيده", `في "${honesty.notTyped[honesty.notTyped.length - 1]}"${honesty.notTyped.length > 1 ? ` و${honesty.notTyped.length - 1} غيره` : ""}. راجعها معاه قبل ما تعتمد الدرجة.`)
    if (honesty.script) add("bad", "honesty", "script", "حاول يكتب الإجابات بكود", `${times(honesty.script)}. كود أو إضافة في المتصفح حاولت تملى الإجابة، والمنصة منعتها.`)
    if (honesty.blocked) add("warn", "honesty", "paste", "حاول يلصق إجابات جاهزة", `${times(honesty.blocked)}. المنصة منعته، فاللصق مدخلش في إجابته.`)
    if (honesty.devtools) add("warn", "honesty", "devtools", "حاول يفتح أدوات المطور في الامتحان", `${times(honesty.devtools)}. الإجابات الصح مش موجودة على جهازه أصلاً، فمش هيلاقيها.`)
    if (honesty.closed || honesty.left >= 2) add("warn", "honesty", "left", "بيخرج من صفحة الامتحان", `${times(honesty.left)}${honesty.closed ? `، و${honesty.closed === 1 ? "امتحان اتقفل" : `${honesty.closed} امتحانات اتقفلت`} بسبب كده` : ""}.`)

    const [mcq, essay] = [typeBars.find((t) => t.id === "mcq"), typeBars.find((t) => t.id === "essay")]
    for (const [a, b, name, other] of [[essay, mcq, "المقالي", "الاختياري"], [mcq, essay, "الاختياري", "المقالي"]] as const) {
        if (a && a.count >= MIN_Q && a.percent < WEAK) add("bad", "level", `weak-${a.id}`, `نقطة ضعفه: ${name}`, `بياخد ${a.percent}% فيه${b && b.count >= MIN_Q ? `، مقابل ${b.percent}% في ${other}` : ""} (من ${exam(a.count)}).`)
    }
    for (const u of unitBars.filter((x) => x.count >= MIN_Q && x.percent < WEAK).slice(0, 2)) add("bad", "level", `unit-${u.id}`, `ضعيف في "${u.label}"`, `${u.percent}% من درجات الوحدة دي (من ${exam(u.count)}).`)
    if (trend !== null && trend <= -15) add("warn", "level", "down", "مستواه بينزل", `آخر امتحانين أقل من اللي قبلهم بـ ${-trend} درجة.`)
    if (seen.blank >= MIN_Q && seen.blank / seen.questions >= 0.15) add("warn", "level", "blank", "بيسيب أسئلة فاضية", `ساب ${exam(seen.blank)} من ${seen.questions}.`)
    if (honesty.timeouts >= 2) add("warn", "level", "slow", "الوقت بيخلص منه", `في ${honesty.timeouts} امتحانات اتسلّمت لوحدها. ممكن يكون محتاج تدريب على السرعة.`)
    if (skipped.length) add("warn", "watch", "skipped", "بيعلّم الدرس خلصان من غير ما يتفرج", skipped.length === 1 ? `"${skipped[0]}" اتفرج على أقل من نصّه.` : `${skipped.length} دروس اتفرج على أقل من نصّها.`)
    else if (opened.length >= 2 && watched !== null && watched < 50) add("warn", "watch", "low-watch", "مش بيكمّل الفيديوهات", `بيتفرج على ${watched}% من الفيديو في المتوسط.`)
    const lastSeen = Math.max(0, ...enr.map((e) => ms(e.last_accessed)), ...subs.map((s) => ms(s.submitted_at)), ...watch.map((d) => ms(d.last_at)))
    const away = lastSeen ? Math.floor((now - lastSeen) / DAY) : 0
    if (away >= 7) add("warn", "watch", "away", "غايب عن المنصة", `آخر نشاط ليه من ${away} يوم.`)

    for (const t of typeBars.filter((x) => x.count >= MIN_Q && x.percent >= STRONG)) add("good", "level", `strong-${t.id}`, `قوي في ${t.label}`, `بياخد ${t.percent}% (من ${exam(t.count)}).`)
    const best = unitBars.filter((x) => x.count >= MIN_Q && x.percent >= STRONG).pop()
    if (best && unitBars.length > 1) add("good", "level", `best-${best.id}`, `شاطر في "${best.label}"`, `${best.percent}% من درجات الوحدة.`)
    if (trend !== null && trend >= 15) add("good", "level", "up", "مستواه بيتحسن", `آخر امتحانين أعلى من اللي قبلهم بـ ${trend} درجة.`)
    if (opened.length >= 2 && watched !== null && watched >= 85) add("good", "watch", "good-watch", "بيكمّل الفيديوهات", `بيتفرج على ${watched}% من الفيديو في المتوسط.`)

    return {
        level: { score, label: levelLabel(score), parts: parts.map(({ label, value }) => ({ label, value })) },
        notes,
        types: typeBars,
        units: unitBars,
        exams,
        watch: { percent: watched, opened: opened.length, total: all.length, courses: watchCourses },
    }
}
