import type { Metadata } from "next"
import Link from "next/link"
import { MessageCircle } from "lucide-react"
import { Navbar } from "@/components/navbar"
import { Button } from "@/components/ui/button"
import { SupportInfo } from "@/components/support-info"
import { PlanCard } from "@/components/plans/plan-card"
import { EarningsCalculator } from "@/components/landing/earnings-calculator"
import { Faq, SectionHead, SiteFooter, Steps } from "@/components/landing/parts"
import { LighthouseArt } from "@/components/landing/lighthouse-art"
import { ExamPreview, ReportPreview, VideoPreview, WithdrawPreview } from "@/components/landing/previews"
import { LighthouseStage, MoleculeStage } from "@/components/landing/stage"
import { TeacherTour } from "@/components/landing/teacher-tour"
import { PLAN_LIST, PLANS, formatRate } from "@/lib/plans"

const TITLE = "انشر كورساتك أونلاين واحمي شرحك | أكاديمية المنارة"
const DESCRIPTION = "منصة للمدرسين في مصر: فيديوهات عليها بيانات كل طالب، امتحانات بمعادلات وصور، تقارير لولي الأمر، وأرباح تسحبها كل أسبوع. ابدأ من غير اشتراك شهري."

export const metadata: Metadata = {
    title: { absolute: TITLE },
    description: DESCRIPTION,
    openGraph: { title: TITLE, description: DESCRIPTION, url: "/", locale: "ar_EG", type: "website" },
}

const SIGNUP = "/signup?role=instructor"
const FREE_RATE = formatRate(PLANS.starter.commissionRate)
const H2 = "text-3xl font-bold leading-snug text-balance sm:text-4xl sm:leading-snug"

const BEFORE_AFTER: [string, string][] = [
    ["فيديوهاتك بتلف من جروب لجروب", "كل طالب بيتفرج وبياناته على الفيديو"],
    ["رصة ورق مستنية تتصحح", "الاختياري بيتصحح لوحده، والمقالي تصححه من الشاشة"],
    ["كشكول فيه مين دفع ومين لسه", "الطالب بيشترك من محفظته، وكل بيعة متسجلة"],
    ["ولي أمر بيسألك: ابني عامل إيه؟", "لينك تقرير فيه الدرجات والتقدم"],
]

export default function HomePage() {
    return (
        <div className="flex min-h-dvh flex-col overflow-x-clip bg-background">
            <Navbar />
            <main className="flex-1">
                {/* The teacher is the lighthouse; the paper boats are the students. */}
                <section className="px-2 pt-4 sm:px-[2.5%] sm:pt-7">
                    <div className="relative isolate overflow-hidden rounded-3xl bg-[linear-gradient(#081626,#0d2747_62%,#123a63)] text-white">
                        <LighthouseStage />
                        <div className="relative flex min-h-[52rem] flex-col px-5 pt-10 sm:px-10 sm:pt-14 lg:min-h-[max(38rem,calc(100dvh-8.5rem))] lg:justify-center lg:px-16 lg:py-14">
                            <div className="lg:w-[52%]">
                                <h1 className="text-[2.6rem] font-bold leading-[1.25] text-balance sm:text-6xl sm:leading-[1.2] xl:text-7xl xl:leading-[1.2]">
                                    اشرح انت، والباقي على المنارة
                                </h1>
                                <p className="mt-5 max-w-xl text-lg leading-relaxed text-[#d3e0ee] sm:text-xl sm:leading-relaxed">
                                    ارفع فيديوهاتك وامتحاناتك مرة واحدة. المنصة بتحمي شرحك، وبتصحح الاختياري، وبتوصّل مستوى الطالب لولي أمره، وبتجمع أرباحك.
                                </p>
                                <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                                    <Button size="lg" className="h-14 bg-[#ffd27a] px-7 text-lg font-bold text-[#0a1a2f] hover:bg-[#ffdf9e]" asChild>
                                        <Link href={SIGNUP}>افتح حساب مدرس مجاناً</Link>
                                    </Button>
                                    <Button size="lg" variant="outline" className="h-14 border-white/35 bg-[#0a1a2f]/50 px-7 text-lg font-semibold text-white hover:bg-white/15 hover:text-white dark:border-white/35 dark:bg-[#0a1a2f]/50 dark:hover:bg-white/15" asChild>
                                        <a href="#earnings">احسب هتكسب كام</a>
                                    </Button>
                                </div>
                                <p className="mt-5 text-sm leading-relaxed text-[#d3e0ee]">
                                    من غير اشتراك شهري، والمنصة بتاخد {FREE_RATE} من كل بيع.{" "}
                                    <Link href="/students" className="inline-flex min-h-11 items-center font-semibold text-[#ffd27a] underline underline-offset-4">انت طالب؟</Link>
                                </p>
                            </div>
                        </div>
                    </div>
                </section>

                <section className="container mx-auto pt-20 sm:pt-28">
                    <SectionHead title="انت مدرس، مش محاسب ولا مصحح ورق">شوف نفس الشغل دلوقتي، وشكله على المنارة.</SectionHead>
                    <ul className="border-t">
                        {BEFORE_AFTER.map(([before, after]) => (
                            <li key={before} className="grid gap-1.5 border-b py-5 md:grid-cols-[1fr_1.3fr] md:items-center md:gap-10 md:py-6">
                                <span className="text-muted-foreground line-through decoration-muted-foreground/50 md:text-lg">{before}</span>
                                <span className="text-lg font-bold leading-relaxed md:text-xl">{after}</span>
                            </li>
                        ))}
                    </ul>
                </section>

                <section className="container mx-auto grid items-center gap-10 py-20 sm:py-28 lg:grid-cols-[1fr_1.35fr] lg:gap-16">
                    <div>
                        <h2 className={H2}>اللي يصوّر شرحك، بياناته عليه</h2>
                        <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
                            كود الطالب وإيميله بيتحركوا على الفيديو طول ما هو شغال. لو الشرح اتسرّب، هتعرف من أنهي حساب.
                        </p>
                        <ul className="mt-6 space-y-3 leading-relaxed">
                            <li className="border-s-2 border-[#d99a2b] ps-4">حساب الطالب بيفتح على جهاز واحد في نفس الوقت.</li>
                            <li className="border-s-2 border-[#d99a2b] ps-4">حط سؤال في نص الفيديو، والطالب يجاوبه ويكمّل.</li>
                            <li className="border-s-2 border-[#d99a2b] ps-4">المحتوى ملكك انت، ومكتوب في الشروط.</li>
                        </ul>
                    </div>
                    <VideoPreview />
                </section>

                <section className="bg-muted/50 py-20 sm:py-28">
                    <div className="container mx-auto grid gap-16 lg:grid-cols-[1.25fr_1fr] lg:gap-20">
                        <div>
                            <h2 className={H2}>امتحانك زي ما بتحطه على الورق</h2>
                            <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
                                الصق أسئلتك كلها مرة واحدة. الاختياري بيتصحح لوحده، والمقالي بيوصلك بالمعادلات وصور ورقة الطالب، وانت تحط الدرجة.
                            </p>
                            <div className="mt-8"><ExamPreview grading /></div>
                        </div>
                        <div>
                            <h2 className={H2}>ولي الأمر يطمّن من موبايله</h2>
                            <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
                                ابعتله لينك فيه درجات ابنه وتقدمه. بيفتحه من غير ما يعمل حساب.
                            </p>
                            <div className="mt-8"><ReportPreview /></div>
                        </div>
                    </div>
                </section>

                <section className="container mx-auto py-20 sm:py-28">
                    <SectionHead title="جرّب يوم من شغلك هنا">دوس على أي حاجة وشوفها بتتعمل إزاي.</SectionHead>
                    <TeacherTour />
                    <Button size="lg" className="mt-10 h-14 w-full px-7 text-lg font-bold sm:w-auto" asChild>
                        <Link href={SIGNUP}>افتح حساب وجرّبها بنفسك</Link>
                    </Button>
                </section>

                <section className="px-2 sm:px-[2.5%]">
                    <div className="grid gap-8 rounded-3xl bg-[#12453a] px-5 py-12 text-white sm:px-10 sm:py-16 lg:grid-cols-2 lg:items-center lg:gap-14 lg:px-16">
                        <div>
                            <h2 className={H2}>طلابك معاهم 5 معامل مجاناً</h2>
                            <p className="mt-4 max-w-xl text-lg leading-relaxed text-[#d6e9e0]">
                                اشرح الزاوية في الفيديو، وسيب الطالب يلفّ الجزيء بإيده. فيزياء وكيمياء ورياضيات وفضاء، من غير أي تكلفة عليك أو عليه.
                            </p>
                            <Button size="lg" variant="outline" className="mt-7 h-14 w-full border-white/35 bg-transparent px-7 text-lg font-semibold text-white hover:bg-white/15 hover:text-white sm:w-auto dark:border-white/35 dark:bg-transparent dark:hover:bg-white/15" asChild>
                                <Link href="/labs">شوف المعامل</Link>
                            </Button>
                        </div>
                        <MoleculeStage />
                    </div>
                </section>

                <section id="earnings" className="container mx-auto scroll-mt-24 py-20 sm:py-28">
                    <SectionHead title="احسب هتكسب كام">
                        حرّك السعر وعدد الطلاب. دي نفس العمولة اللي بتتحسب عليك فعلاً، وتقدر تطلب سحب أرباحك مرة كل أسبوع.
                    </SectionHead>
                    <EarningsCalculator />
                    <div id="pricing" className="mt-16 grid scroll-mt-28 gap-6 md:grid-cols-3">
                        {PLAN_LIST.map((plan) => (
                            <PlanCard key={plan.id} plan={plan} ribbon={plan.id === "starter" ? "باقتك عند التسجيل" : null} emphasized={plan.id === "starter"}>
                                <Button size="lg" variant={plan.id === "starter" ? "default" : "outline"} className="h-12 w-full font-bold" asChild>
                                    <Link href={SIGNUP}>{plan.monthlyPrice === 0 ? "ابدأ مجاناً" : "سجّل وبعدها رقّي"}</Link>
                                </Button>
                            </PlanCard>
                        ))}
                    </div>
                </section>

                <section className="bg-muted/50 py-20 sm:py-28">
                    <div className="container mx-auto grid items-center gap-10 lg:grid-cols-[1fr_1.15fr] lg:gap-16">
                        <div>
                            <h2 className={H2}>عارف فلوسك فين كل يوم</h2>
                            <ul className="mt-6 space-y-5 text-lg leading-relaxed">
                                <li><strong className="block">نصيبك بيتحسب وقت البيعة</strong><span className="text-muted-foreground">العمولة بتتخصم مرة واحدة، والباقي بينزل في محفظتك فوراً.</span></li>
                                <li><strong className="block">بتطلب السحب مرة كل 7 أيام</strong><span className="text-muted-foreground">الصفحة بتقولك فاضل كام يوم، وبتسحب على إنستاباي أو محفظة موبايل أو بنك.</span></li>
                                <li><strong className="block">كل سحبة ليها سجل وإيصال</strong><span className="text-muted-foreground">تشوف المبلغ والتاريخ والحالة، وتطبع الإيصال وقت ما تحتاجه.</span></li>
                            </ul>
                        </div>
                        <WithdrawPreview />
                    </div>
                </section>

                <section className="container mx-auto py-20 sm:py-28">
                    <SectionHead title="المنارة مناسبة ليك؟">نقولهالك بصراحة قبل ما تسجّل.</SectionHead>
                    <div className="grid gap-10 md:grid-cols-2 md:gap-16">
                        <div>
                            <h3 className="border-b-2 border-foreground pb-3 text-xl font-bold">أيوه، لو</h3>
                            <ul className="mt-4 space-y-3 text-lg leading-relaxed">
                                <li>عندك طلاب وعايز مكان واحد يجمعهم.</li>
                                <li>عايز امتحانات ومتابعة، مش فيديوهات بس.</li>
                                <li>بتخاف على شرحك يتسرّب.</li>
                            </ul>
                        </div>
                        <div>
                            <h3 className="border-b-2 pb-3 text-xl font-bold text-muted-foreground">لأ، لو</h3>
                            <ul className="mt-4 space-y-3 text-lg leading-relaxed text-muted-foreground">
                                <li>مستني المنصة تجيبلك طلاب. إحنا بنديك الأدوات، وطلابك بييجوا بسمعتك.</li>
                                <li>عايز الكورس ينزل من غير مراجعة.</li>
                                <li>محتاج تسحب فلوسك كل يوم.</li>
                            </ul>
                        </div>
                    </div>
                </section>

                <section className="border-t py-20 sm:py-28">
                    <div className="container mx-auto">
                        <SectionHead title="من التسجيل لأول طالب" />
                        <Steps
                            items={[
                                { title: "سجّل كمدرس", text: "اكتب بياناتك وتخصصك. فريق المنارة بيراجع الحساب ويفعّله." },
                                { title: "ارفع كورسك", text: "ضيف الدروس والملفات والامتحانات من لوحة التحكم. بنراجع الكورس قبل ما ينزل." },
                                { title: "ابعت اللينك لطلابك", text: "الطالب يشترك من محفظته، وانت تتابع الدرجات والأرباح من مكان واحد." },
                            ]}
                        />
                    </div>
                </section>

                <section className="container mx-auto grid gap-8 pb-20 sm:pb-28 lg:grid-cols-[1fr_1.6fr] lg:gap-16">
                    <h2 className={H2}>أسئلة المدرسين قبل التسجيل</h2>
                    <Faq
                        items={[
                            { q: "أستلم فلوسي إزاي؟", a: "بتطلب السحب من لوحة التحكم مرة كل 7 أيام، على إنستاباي أو محفظة موبايل أو حساب بنك. الإدارة بتراجع الطلب وبتحوّل المبلغ." },
                            { q: "طلابي هيدفعوا إزاي؟", a: "الطالب بيحوّل المبلغ ويرفع صورة التحويل، والرصيد بيتضاف لمحفظته بعد المراجعة. بعدها بيشترك في الكورس من رصيده." },
                            { q: "طلابي الحاليين يدخلوا إزاي؟", a: "بتبعتلهم لينك الكورس على جروباتك. كل طالب بيعمل حسابه، والفريق بيفعّله، وبعدها يشترك." },
                            { q: "حجم الفيديو لحد كام؟", a: "لحد 1 جيجا للفيديو الواحد، أو تحط لينك يوتيوب. ولو الفيديو أكبر، قسّمه على درسين." },
                            { q: "لو طالب حصله ظرف في الامتحان؟", a: "تفتح ملفه وتسمحله يعيد، ونتيجته القديمة بتفضل محفوظة عندك." },
                            { q: "لو معرفش في التكنولوجيا؟", a: "جوه حسابك دليل بيشرح كل حاجة خطوة خطوة بأسماء الزراير، ولو وقفت في حاجة كلّم الدعم من نفس الصفحة." },
                            { q: "ينفع مساعديني يشتغلوا معايا؟", a: `أيوه. في باقة ${PLANS.pro.name} تعمل حسابات لحد ${PLANS.pro.teamLimit} مساعدين، وفي ${PLANS.center.name} لحد ${PLANS.center.teamLimit}. كل واحد بيشوف القسم بتاعه بس، والسحب ليك إنت بس.` },
        { q: "لازم أدفع اشتراك؟", a: `لأ. باقة ${PLANS.starter.name} مجانية، والعمولة ${FREE_RATE} من كل بيع. الباقات التانية بتقلل العمولة لما مبيعاتك تكبر.` },
                            { q: "المعامل الافتراضية بفلوس؟", a: <>لأ، المعامل الخمسة مجانية لكل الطلاب المسجلين. <Link href="/labs" className="inline-flex min-h-11 items-center font-semibold text-foreground underline underline-offset-4">شوف المعامل</Link></> },
                        ]}
                    />
                </section>

                <section className="px-2 pb-10 sm:px-[2.5%]">
                    <div className="relative isolate overflow-hidden rounded-3xl bg-[linear-gradient(#081626,#0d2747_62%,#123a63)] text-white">
                        <LighthouseArt className="absolute inset-x-0 bottom-0 -z-10 h-72 w-full lg:left-0 lg:right-auto lg:h-full lg:w-1/2" />
                        <div className="px-5 pb-80 pt-12 sm:px-12 sm:pt-16 lg:ms-0 lg:w-[54%] lg:py-24 lg:ps-16">
                            <h2 className="text-4xl font-bold leading-snug text-balance sm:text-5xl sm:leading-snug">طلابك مستنيين شرحك</h2>
                            <p className="mt-3 max-w-xl text-lg leading-relaxed text-[#d3e0ee]">افتح حسابك دلوقتي من غير اشتراك. ولو لسه عندك سؤال، كلّمنا على واتساب.</p>
                            <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                                <Button size="lg" className="h-14 bg-[#ffd27a] px-7 text-lg font-bold text-[#0a1a2f] hover:bg-[#ffdf9e]" asChild>
                                    <Link href={SIGNUP}>افتح حساب مدرس مجاناً</Link>
                                </Button>
                                <SupportInfo type="phone" linkType="wa" className="inline-flex h-14 items-center justify-center gap-2 whitespace-nowrap rounded-2xl border border-white/35 bg-[#0a1a2f]/50 px-7 text-lg font-semibold transition-colors hover:bg-white/15">
                                    <MessageCircle className="h-5 w-5" aria-hidden /> كلّمنا على واتساب
                                </SupportInfo>
                            </div>
                        </div>
                    </div>
                </section>
            </main>
            <SiteFooter />
        </div>
    )
}
