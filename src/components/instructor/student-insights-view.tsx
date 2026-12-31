"use client"

import { useState, type ReactNode } from "react"
import { AlertTriangle, ChevronDown, Eye, Loader2, RotateCw, ShieldAlert, Sparkles, TrendingDown } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { Bar, ExamDetail, Insights, Note, WatchLesson } from "@/lib/student-insights"

/** One spacing for the whole student file: every box is this card, every gap is 4. */
export function Box({ title, hint, children, className = "" }: { title?: string; hint?: string; children: ReactNode; className?: string }) {
    return (
        <section className={`rounded-2xl border bg-card p-5 ${className}`}>
            {title && (
                <div className="mb-4">
                    <h2 className="text-base font-bold">{title}</h2>
                    {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
                </div>
            )}
            {children}
        </section>
    )
}

export const Empty = ({ children }: { children: ReactNode }) => <p className="py-8 text-center text-sm text-muted-foreground">{children}</p>

const tone = (p: number) => (p >= 80 ? "emerald" : p >= 60 ? "amber" : "rose")
const FILL = { emerald: "bg-emerald-500", amber: "bg-amber-500", rose: "bg-rose-500" }
const TEXT = { emerald: "text-emerald-600 dark:text-emerald-400", amber: "text-amber-600 dark:text-amber-400", rose: "text-rose-600 dark:text-rose-400" }
export const scoreText = (p: number) => TEXT[tone(p)]

export function Meter({ value, label, neutral }: { value: number; label: string; neutral?: boolean }) {
    return (
        <div role="progressbar" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} className="h-2 overflow-hidden rounded-full bg-muted">
            <div className={`h-full rounded-full ${neutral ? "bg-sky-500" : FILL[tone(value)]}`} style={{ width: `${Math.min(100, value)}%` }} />
        </div>
    )
}

function Row({ label, sub, value, neutral }: { label: string; sub?: string; value: number; neutral?: boolean }) {
    return (
        <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0">
                    <span className="font-medium">{label}</span>
                    {sub && <span className="ms-2 text-xs text-muted-foreground">{sub}</span>}
                </span>
                <span className="shrink-0 font-bold tabular-nums">{value}%</span>
            </div>
            <Meter value={value} label={label} neutral={neutral} />
        </div>
    )
}

function Ring({ score }: { score: number | null }) {
    const c = 2 * Math.PI * 42
    return (
        <div className="relative h-28 w-28 shrink-0">
            <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden>
                <circle cx="50" cy="50" r="42" fill="none" strokeWidth="9" className="stroke-muted" />
                {!!score && <circle cx="50" cy="50" r="42" fill="none" strokeWidth="9" strokeLinecap="round" stroke="currentColor" strokeDasharray={`${(score / 100) * c} ${c}`} className={scoreText(score)} />}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-2xl font-black tabular-nums leading-none">{score ?? "—"}</span>
                {score !== null && <span className="mt-1 text-[11px] text-muted-foreground">من 100</span>}
            </div>
        </div>
    )
}

const LOOK = {
    bad: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
    warn: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
    good: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
}
function NoteRow({ n }: { n: Note }) {
    const Icon = n.tone === "good" ? Sparkles : n.kind === "honesty" ? ShieldAlert : n.kind === "watch" ? Eye : n.tone === "bad" ? TrendingDown : AlertTriangle
    return (
        <li className="flex items-start gap-3">
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${LOOK[n.tone]}`}>
                <Icon className="h-4 w-4" aria-hidden />
            </span>
            <div className="min-w-0">
                <p className="text-sm font-bold leading-6">{n.title}</p>
                <p className="text-xs leading-5 text-muted-foreground">{n.detail}</p>
            </div>
        </li>
    )
}

export function InsightsState({ failed, onRetry }: { failed: boolean; onRetry: () => void }) {
    return (
        <Box>
            <div className="flex flex-col items-center gap-3 py-8 text-sm text-muted-foreground">
                {failed ? (
                    <>
                        <p>التقييم ما حمّلش.</p>
                        <Button size="sm" variant="secondary" onClick={onRetry} className="gap-2 rounded-xl">
                            <RotateCw className="h-4 w-4" /> جرّب تاني
                        </Button>
                    </>
                ) : (
                    <>
                        <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
                        <p>بنحسب مستوى الطالب...</p>
                    </>
                )}
            </div>
        </Box>
    )
}

const SHOWN = 4
function NotesBox({ title, empty, list }: { title: string; empty: string; list: Note[] }) {
    const [all, setAll] = useState(false)
    return (
        <Box title={title}>
            {list.length ? (
                <ul className="space-y-4">
                    {(all ? list : list.slice(0, SHOWN)).map((n) => (
                        <NoteRow key={n.id} n={n} />
                    ))}
                </ul>
            ) : (
                <Empty>{empty}</Empty>
            )}
            {list.length > SHOWN && (
                <Button variant="ghost" size="sm" className="mt-3 w-full rounded-xl text-muted-foreground" onClick={() => setAll(!all)}>
                    {all ? "عرض أقل" : `عرض الباقي (${list.length - SHOWN})`}
                </Button>
            )}
        </Box>
    )
}
export function Overview({ data }: { data: Insights }) {
    const honesty = data.notes.filter((n) => n.kind === "honesty")
    const weak = data.notes.filter((n) => n.tone !== "good" && n.kind !== "honesty")
    const good = data.notes.filter((n) => n.tone === "good")
    const bars = (title: string, list: Bar[]) =>
        list.length > 0 && (
            <div className="space-y-4">
                <h3 className="text-xs font-bold text-muted-foreground">{title}</h3>
                {list.map((b) => (
                    <Row key={b.id} label={b.label} sub={`${b.count} ${b.count >= 3 && b.count <= 10 ? "أسئلة" : "سؤال"}`} value={b.percent} />
                ))}
            </div>
        )
    return (
        <div className="grid gap-4 lg:grid-cols-2">
            <Box title="مستواه العام">
                <div className="flex flex-col items-center gap-5 sm:flex-row">
                    <div className="flex flex-col items-center gap-2">
                        <Ring score={data.level.score} />
                        <p className={`text-sm font-bold ${data.level.score === null ? "text-muted-foreground" : scoreText(data.level.score)}`}>{data.level.label}</p>
                    </div>
                    <div className="w-full flex-1 space-y-4">
                        {data.level.score === null && <p className="text-xs leading-5 text-muted-foreground">التقييم بيظهر بعد أول امتحان متصحح.</p>}
                        {data.level.parts.map((p) => (
                            <Row key={p.label} label={p.label} value={p.value} neutral />
                        ))}
                    </div>
                </div>
                {data.level.score !== null && <p className="mt-4 border-t pt-3 text-[11px] leading-5 text-muted-foreground">الدرجات ليها الوزن الأكبر، وبعدها المشاهدة وإكمال الكورس. محاولات الغش مش داخلة في الرقم.</p>}
            </Box>

            <NotesBox title="محتاج يتحسن في" empty="مفيش نقطة ضعف واضحة لحد دلوقتي." list={weak} />
            <Box title="درجاته في الأسئلة" hint="من آخر محاولة في كل امتحان">
                {data.types.length ? (
                    <div className="space-y-6">
                        {bars("حسب نوع السؤال", data.types)}
                        {bars("حسب الوحدة، الأضعف الأول", data.units)}
                    </div>
                ) : (
                    <Empty>لسه مفيش أسئلة متصححة.</Empty>
                )}
            </Box>
            <NotesBox title="محاولات الغش" empty="مفيش أي محاولة غش متسجلة." list={honesty} />
            {good.length > 0 && (
                <Box title="نقاط قوته" className="lg:col-span-2">
                    <ul className="grid gap-4 sm:grid-cols-2">
                        {good.map((n) => (
                            <NoteRow key={n.id} n={n} />
                        ))}
                    </ul>
                </Box>
            )}
        </div>
    )
}

/** Opens under an exam: time, what happened inside it, then every question with its mark. */
export function ExamDetails({ d }: { d: ExamDetail }) {
    return (
        <div className="space-y-4 rounded-xl bg-muted/40 p-4">
            {(d.minutes !== null || d.timeout) && (
                <p className="text-xs text-muted-foreground">
                    {d.minutes !== null && `خلّصه في ${d.minutes === 1 ? "دقيقة" : d.minutes === 2 ? "دقيقتين" : d.minutes <= 10 ? `${d.minutes} دقايق` : `${d.minutes} دقيقة`}${d.allowed ? ` من ${d.allowed}` : ""}`}
                    {d.timeout && `${d.minutes !== null ? "، و" : ""}الوقت خلص قبل ما يسلّم`}
                </p>
            )}
            {d.events.length > 0 && (
                <ul className="space-y-2">
                    {d.events.map((e) => (
                        <li key={e.text} className={`flex items-start gap-2 rounded-lg px-3 py-2 text-xs font-medium leading-5 ${LOOK[e.tone]}`}>
                            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                            {e.text}
                        </li>
                    ))}
                </ul>
            )}
            {d.questions.length ? (
                <ul className="divide-y">
                    {d.questions.map((q) => (
                        <li key={q.n} className="flex items-start justify-between gap-3 py-2.5 text-sm">
                            <span className="min-w-0">
                                <span className="line-clamp-2 leading-6">
                                    {q.n}. {q.text}
                                </span>
                                <span className="text-xs text-muted-foreground">{q.type === "essay" ? "مقالي" : "اختياري"}</span>
                            </span>
                            <span className={`shrink-0 text-xs font-bold leading-6 ${q.earned === null || q.blank ? "text-muted-foreground" : scoreText((q.earned / q.points) * 100)}`}>
                                {q.blank ? "سابه فاضي" : q.earned === null ? "مستني التصحيح" : `${q.earned} من ${q.points}`}
                            </span>
                        </li>
                    ))}
                </ul>
            ) : (
                <p className="text-xs text-muted-foreground">أسئلة الامتحان ده اتمسحت من الكورس.</p>
            )}
        </div>
    )
}

function LessonRow({ l }: { l: WatchLesson }) {
    const facts = [
        l.percent === null ? (l.completed ? "معلّمه خلصان، ومفيش قياس ليه" : "لسه ما فتحوش") : l.minutes ? `قعد عليه ${l.minutes} دقيقة` : "فتحه من غير ما يكمّل",
        l.last_at ? `آخر مرة ${new Date(l.last_at).toLocaleDateString("ar-EG", { day: "numeric", month: "long" })}` : "",
        l.wrong ? `غلط ${l.wrong} مرة في أسئلة الفيديو` : "",
    ].filter(Boolean)
    return (
        <li className="space-y-2 py-3">
            <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 truncate font-medium">{l.title}</span>
                <span className="shrink-0 font-bold tabular-nums">{l.percent === null ? "—" : `${l.percent}%`}</span>
            </div>
            {l.percent !== null && <Meter value={l.percent} label={`مشاهدة ${l.title}`} />}
            <p className="text-xs text-muted-foreground">{facts.join(" • ")}</p>
        </li>
    )
}

export function Watching({ data }: { data: Insights["watch"] }) {
    if (!data.courses.length)
        return (
            <Box>
                <Empty>مفيش فيديوهات في كورساته.</Empty>
            </Box>
        )
    return (
        <div className="space-y-4">
            <Box>
                <div className="grid grid-cols-2 gap-4 text-center">
                    <div>
                        <p className="text-2xl font-black tabular-nums">{data.percent === null ? "—" : `${data.percent}%`}</p>
                        <p className="mt-1 text-xs text-muted-foreground">متوسط مشاهدة اللي فتحه</p>
                    </div>
                    <div>
                        <p className="text-2xl font-black tabular-nums">
                            {data.opened} <span className="text-sm font-medium text-muted-foreground">من {data.total}</span>
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">فيديوهات فتحها</p>
                    </div>
                </div>
                <p className="mt-4 border-t pt-3 text-[11px] leading-5 text-muted-foreground">بنحسب الأجزاء اللي اشتغلت فعلاً، والجزء اللي نطّ عليه مش محسوب. القياس بدأ يوم 31 ديسمبر 2026، وفيديوهات Google Drive مش بتتقاس.</p>
            </Box>
            {data.courses.map((c, i) => (
                <details key={c.id} open={i === 0} className="group rounded-2xl border bg-card">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-5 [&::-webkit-details-marker]:hidden">
                        <span className="min-w-0 truncate text-base font-bold">{c.title}</span>
                        <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition group-open:rotate-180" aria-hidden />
                    </summary>
                    <ul className="divide-y px-5 pb-3">
                        {c.lessons.map((l) => (
                            <LessonRow key={l.id} l={l} />
                        ))}
                    </ul>
                </details>
            ))}
        </div>
    )
}
