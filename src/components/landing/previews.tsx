import { Camera, Check, Pause, Sigma, Volume2 } from "lucide-react"
import { cn } from "@/lib/utils"

/** Drawn previews of real platform screens. All names and grades in them are examples. */

function Frame({ className, label, children }: { className?: string; label: string; children: React.ReactNode }) {
    return (
        <figure role="img" aria-label={label} className={cn("overflow-hidden rounded-3xl border bg-card text-card-foreground", className)}>
            {children}
        </figure>
    )
}

export function VideoPreview({ question = false }: { question?: boolean }) {
    return (
        <Frame label={question ? "درس فيديو واقف على سؤال للطالب" : "درس فيديو عليه كود الطالب وإيميله"}>
            <div className="relative aspect-[4/3] bg-[#f4f1e6] text-[#1e2b38] sm:aspect-video">
                <div className="absolute inset-0 p-5 sm:p-8">
                    <p className="text-lg font-bold sm:text-2xl">قانون نيوتن الثاني</p>
                    <p dir="ltr" className="mt-1 text-right font-serif text-3xl italic sm:text-5xl">F = m a</p>
                </div>
                <svg viewBox="0 0 400 225" className="absolute inset-0 h-full w-full" aria-hidden="true">
                    <path d="M30 172h340" stroke="#1e2b38" strokeWidth="2.500" />
                    <path d="M118 112h74v60h-74z" fill="#cfe0ee" stroke="#1e2b38" strokeWidth="2.500" />
                    <path d="M192 142h78m-13-9 14 9-14 9" fill="none" stroke="#d4483f" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
                    <text x="155" y="148" textAnchor="middle" fontSize="16" fontWeight="700" fill="#1e2b38">m</text>
                    <text x="286" y="148" fontSize="18" fontWeight="700" fill="#d4483f">F</text>
                </svg>
                {!question && (
                    <span dir="ltr" className="landing-watermark absolute rounded-md bg-black/45 px-2.5 py-1 text-[11px] font-medium text-white sm:text-sm">
                        ST-20418 • ahmed@example.com
                    </span>
                )}
                {question && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/55 p-3">
                        <div className="w-full max-w-sm rounded-2xl bg-card p-4 text-card-foreground shadow-xl sm:p-5">
                            <p className="text-sm font-bold sm:text-base">لو القوة زادت للضعف والكتلة ثابتة، العجلة:</p>
                            <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
                                <span className="rounded-xl border px-3 py-2">تقل للنص</span>
                                <span className="flex items-center justify-between rounded-xl border border-emerald-600 bg-emerald-600/10 px-3 py-2 font-semibold">
                                    تزيد للضعف <Check className="h-4 w-4 text-emerald-600" />
                                </span>
                            </div>
                        </div>
                    </div>
                )}
            </div>
            <div dir="ltr" className="flex items-center gap-3 px-4 py-3 text-muted-foreground">
                <Pause className="h-4 w-4 shrink-0" />
                <span className="relative h-1 flex-1 rounded-full bg-muted">
                    <span className="absolute inset-y-0 left-0 w-2/5 rounded-full bg-foreground" />
                    <span className="absolute left-2/5 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#d99a2b]" />
                </span>
                <span className="text-xs tabular-nums">12:40</span>
                <Volume2 className="h-4 w-4 shrink-0" />
            </div>
        </Frame>
    )
}

export function ExamPreview({ grading = false }: { grading?: boolean }) {
    return (
        <Frame label={grading ? "صفحة تصحيح سؤال مقالي فيه معادلة وصورة" : "سؤال مقالي بزرار المعادلة وزرار تصوير الإجابة"} className="p-4 sm:p-6">
            <div className="flex items-baseline justify-between gap-3">
                <p className="font-bold">اكتب معادلة احتراق الهيدروجين موزونة</p>
                <span className="shrink-0 text-sm text-muted-foreground">5 درجات</span>
            </div>
            <div className="mt-4 rounded-2xl bg-muted/60 p-4">
                <p className="text-sm text-muted-foreground">الهيدروجين بيتفاعل مع الأكسجين ويطلع مية:</p>
                <p dir="ltr" className="mt-2 text-center font-serif text-xl sm:text-2xl">
                    2H<sub>2</sub> + O<sub>2</sub> → 2H<sub>2</sub>O
                </p>
            </div>
            <div className="mt-3 flex items-stretch gap-3">
                <div className="relative h-24 w-32 shrink-0 overflow-hidden rounded-2xl bg-[#fbf8ec]">
                    <svg viewBox="0 0 128 96" className="h-full w-full" aria-hidden="true">
                        {[20, 36, 52, 68, 84].map((y) => <path key={y} d={`M0 ${y}h128`} stroke="#bcd0e2" />)}
                        <path d="M18 0v96" stroke="#e5a19a" />
                        <path d="M28 31q8-12 14 0t14 0 12-2 14 0M28 47q10-10 18 0t20 0 18 0 22-1M28 63q8-10 16 0t18 0" fill="none" stroke="#25446b" strokeWidth="2.200" strokeLinecap="round" />
                    </svg>
                </div>
                {grading ? (
                    <div className="flex flex-1 flex-col justify-center gap-2">
                        <span className="text-sm text-muted-foreground">صورة من ورقة الطالب</span>
                        <span className="flex items-center gap-2">
                            <span className="rounded-xl border-2 border-foreground px-4 py-1.5 text-lg font-bold tabular-nums">5</span>
                            <span className="text-sm">من 5</span>
                        </span>
                    </div>
                ) : (
                    <div className="flex flex-1 flex-col justify-center gap-2 text-sm font-semibold">
                        <span className="flex items-center gap-2 rounded-xl border px-3 py-2"><Sigma className="h-4 w-4" /> معادلة</span>
                        <span className="flex items-center gap-2 rounded-xl border px-3 py-2"><Camera className="h-4 w-4" /> صوّر إجابتك</span>
                    </div>
                )}
            </div>
        </Frame>
    )
}

const BARS: [string, number][] = [["امتحان الوحدة الأولى", 72], ["واجب الحركة", 85], ["امتحان الوحدة الثانية", 91]]

export function ReportPreview() {
    return (
        <Frame label="تقرير مستوى طالب مفتوح على موبايل ولي الأمر" className="mx-auto w-full max-w-72 rounded-[2.25rem] border-[7px] border-[#16202c] p-5">
            <p className="text-xs text-muted-foreground">تقرير مثال</p>
            <p className="mt-1 text-lg font-bold">أحمد، فيزياء 3 ثانوي</p>
            <p className="mt-4 text-5xl font-bold tabular-nums">83%</p>
            <p className="text-sm text-muted-foreground">متوسط درجاته</p>
            <ul className="mt-5 space-y-3">
                {BARS.map(([name, v]) => (
                    <li key={name} className="text-sm">
                        <span className="flex justify-between gap-2"><span>{name}</span><span className="font-semibold tabular-nums">{v}%</span></span>
                        <span className="mt-1 block h-2 rounded-full bg-muted">
                            <span className="block h-full rounded-full bg-emerald-600" style={{ width: `${v}%` }} />
                        </span>
                    </li>
                ))}
            </ul>
        </Frame>
    )
}

/** Seven days, one mark each: how a teacher sees the wait until the next withdrawal. */
export function WithdrawPreview() {
    return (
        <Frame label="مثال لصفحة السحب: فاضل 3 أيام على السحب الجاي، وتحتها سجل السحوبات" className="p-5 sm:p-7">
            <p className="text-sm text-muted-foreground">مثال من صفحة المحفظة والسحب</p>
            <p className="mt-3 text-2xl font-bold sm:text-3xl">فاضل 3 أيام على السحب الجاي</p>
            <div className="mt-4 grid grid-cols-7 gap-1.5">
                {Array.from({ length: 7 }, (_, i) => <span key={i} className={cn("h-2.5 rounded-full", i < 4 ? "bg-[#e0a43a]" : "bg-muted")} />)}
            </div>
            <ul className="mt-6 divide-y border-t">
                {[["2,400", "إنستاباي"], ["1,850", "إنستاباي"], ["3,100", "حساب بنكي"]].map(([amount, how]) => (
                    <li key={amount} className="flex items-center justify-between gap-3 py-3">
                        <span className="font-bold tabular-nums">{amount} ج.م</span>
                        <span className="text-sm text-muted-foreground">{how}</span>
                        <span className="flex items-center gap-1 text-sm font-semibold"><Check className="h-4 w-4" /> تم الدفع</span>
                    </li>
                ))}
            </ul>
        </Frame>
    )
}