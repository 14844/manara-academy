import Link from "next/link"
import {
    BookOpen,
    ShieldCheck,
    ClipboardCheck,
    PlayCircle,
    Users,
    FileBarChart,
    TrendingUp,
    MessagesSquare,
    Wallet,
    Ticket,
    FlaskConical,
    Crown,
    Home,
    Send,
    PencilRuler,
} from "lucide-react"

/** The platform catalog for teachers: what Manara is (and isn't), every tool, what it's for and where it lives. */

export const GUIDE_FEATURES = [
    { Icon: BookOpen, title: "كورسات منظمة", what: "وحدات ودروس فيديو وملفات PDF بترتيب إنت تحدده، والطالب بيفتح الدرس اللي بعده لما يخلص اللي قبله.", why: "الطالب يمشي بخطة واضحة بدل فيديوهات متفرقة على جروبات.", href: "/instructor/courses", tint: "bg-sky-500/10 text-sky-600 dark:text-sky-400" },
    { Icon: ShieldCheck, title: "حماية المحتوى", what: "علامة مائية باسم الطالب على الفيديو، والحساب مربوط بأجهزة الطالب فمينفعش يتشارك.", why: "مجهودك ميتسرقش ومحدش يتفرج ببلاش.", tint: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
    { Icon: ClipboardCheck, title: "امتحانات وواجبات", what: "اختيار من متعدد بيتصحح لوحده، ومقالي بتصححه إنت وتكتب ملاحظتك. الطالب بيشوف نتيجته وأخطاءه، وتقدر تسمحله يعيد.", why: "تعرف مستوى كل طالب من غير ورق ولا تصحيح يدوي للاختياري.", href: "/instructor/grading", tint: "bg-violet-500/10 text-violet-600 dark:text-violet-400" },
    { Icon: PlayCircle, title: "أسئلة جوه الفيديو", what: "سؤال بيظهر للطالب في دقيقة معينة من الشرح ولازم يجاوب علشان يكمل.", why: "تتأكد إنه مركز فعلاً مش سايب الفيديو شغال.", href: "/instructor/courses", tint: "bg-amber-500/10 text-amber-600 dark:text-amber-400" },
    { Icon: Users, title: "ملف لكل طالب", what: "تقدّمه في الكورس، درجاته، محاولاته، طلباته، وتقدر توقف حسابه مؤقتاً (مثلاً مسلّمش الواجب).", why: "صورة كاملة عن كل طالب في مكان واحد.", href: "/instructor/students", tint: "bg-rose-500/10 text-rose-600 dark:text-rose-400" },
    { Icon: FileBarChart, title: "تقارير أولياء الأمور", what: "تقرير فردي أو جماعي بمستوى الطالب ودرجاته، وتبعته لولي الأمر على الواتساب.", why: "ولي الأمر مطمن، وده بيخلّي الطالب يكمل معاك.", href: "/instructor/reports", tint: "bg-teal-500/10 text-teal-600 dark:text-teal-400" },
    { Icon: TrendingUp, title: "الإحصائيات", what: "أداء كل كورس، المشتركين، الإيرادات، والكوبونات اللي اتستخدمت.", why: "تعرف إيه اللي ماشي كويس وتاخد قرارك بالأرقام.", href: "/instructor/analytics", tint: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400" },
    { Icon: MessagesSquare, title: "دعم الطلاب وطلباتهم", what: "دعم آلي 24 ساعة + فريق دعم المنصة. أي شكوى تخص كورسك بتتحوّلك في نفس المحادثة في (طلبات الطلاب).", why: "إنت مش مضطر ترد على كل حاجة، وبيوصلك بس اللي يخصك.", href: "/instructor/requests", tint: "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400" },
    { Icon: Wallet, title: "الدفع والأرباح", what: "الطالب بيشحن محفظته ويشترك، وأرباحك بتتحسب لوحدها وتسحبها من (المحفظة والسحب).", why: "مفيش تحصيل يدوي ولا كشوفات.", href: "/instructor/earnings", tint: "bg-lime-500/10 text-lime-700 dark:text-lime-400" },
    { Icon: Ticket, title: "كوبونات خصم", what: "أكواد خصم لكورساتك تديها لطلاب معينين أو تنشرها.", why: "عروض بداية الموسم أو للطلاب المتفوقين.", href: "/instructor/coupons", tint: "bg-orange-500/10 text-orange-600 dark:text-orange-400" },
    { Icon: FlaskConical, title: "مختبرات افتراضية", what: "تجارب علوم تفاعلية الطالب بيجربها بنفسه على المنصة.", why: "يفهم بإيده بدل ما يحفظ.", tint: "bg-fuchsia-500/10 text-fuchsia-600 dark:text-fuchsia-400" },
    { Icon: Crown, title: "باقتك", what: "مميزات باقتك الحالية ومقارنة بالباقات التانية، وتقدر ترقّي وقت ما تحتاج.", why: "تدفع على قد ما بتستخدم.", href: "/instructor/plan", tint: "bg-yellow-500/10 text-yellow-700 dark:text-yellow-400" },
] as const

export const GUIDE_STEPS = [
    { Icon: PencilRuler, title: "جهّز كورسك", text: "اعمل الكورس ونزّل الدروس والامتحانات، وابعته للمراجعة. بنراجعه ونفعّله في أسرع وقت." },
    { Icon: Send, title: "ابعت اللينك لطلابك", text: "شارك لينك الكورس على جروباتك وصفحاتك. الطالب بيعمل حساب ويشترك من محفظته." },
    { Icon: ClipboardCheck, title: "تابع وصحّح", text: "تابع تقدّمهم، صحّح المقالي، ورد على طلباتهم، وابعت تقارير لأولياء الأمور." },
]

export function GuideIdea() {
    return (
        <div className="rounded-2xl bg-primary/5 p-5 space-y-2">
            <div className="flex items-center gap-2 font-black text-lg">
                <Home className="h-5 w-5 text-primary" /> المنارة بيتك الرقمي مع طلابك
            </div>
            <p className="text-sm leading-relaxed">
                خلّينا نكون واضحين: <b>إحنا مش بنجيبلك طلاب</b>. إنت اللي عندك طلابك وسمعتك، وإحنا بنوفرلك <b>مكان واحد منظم ومحمي</b> يجمعك بيهم: تشرح، وتمتحن، وتتابع، وتتحاسب، من غير جروبات واتساب ولا ورق ولا فيديوهات بتتسرّب.
            </p>
        </div>
    )
}

export function GuideSteps() {
    return (
        <div className="grid sm:grid-cols-3 gap-3">
            {GUIDE_STEPS.map((s, i) => (
                <div key={s.title} className="rounded-2xl border bg-card p-4 space-y-1.5">
                    <div className="flex items-center gap-2 font-black">
                        <span className="h-7 w-7 rounded-full bg-primary/10 text-primary text-sm flex items-center justify-center">{i + 1}</span>
                        {s.title}
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">{s.text}</p>
                </div>
            ))}
        </div>
    )
}

export function GuideFeatures({ compact }: { compact?: boolean }) {
    return (
        <div className={`grid gap-3 ${compact ? "grid-cols-2 sm:grid-cols-3" : "sm:grid-cols-2 lg:grid-cols-3"}`}>
            {GUIDE_FEATURES.map((f) => {
                const body = (
                    <>
                        <div className="flex items-center gap-2">
                            <span className={`h-9 w-9 shrink-0 rounded-xl flex items-center justify-center ${f.tint}`}>
                                <f.Icon className="h-5 w-5" />
                            </span>
                            <span className="font-black text-sm">{f.title}</span>
                        </div>
                        {!compact && (
                            <>
                                <p className="text-xs leading-relaxed">{f.what}</p>
                                <p className="text-xs text-muted-foreground leading-relaxed">
                                    <b className="text-foreground">الهدف:</b> {f.why}
                                </p>
                            </>
                        )}
                    </>
                )
                const cls = `rounded-2xl border bg-card p-4 space-y-2 block ${"href" in f && f.href ? "hover:shadow-sm hover:border-primary/40 transition" : ""}`
                return "href" in f && f.href && !compact ? (
                    <Link key={f.title} href={f.href} className={cls}>
                        {body}
                    </Link>
                ) : (
                    <div key={f.title} className={cls}>
                        {body}
                    </div>
                )
            })}
        </div>
    )
}
