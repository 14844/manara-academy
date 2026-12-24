import type { Metadata } from "next"
import Link from "next/link"
import { MessageCircle } from "lucide-react"
import { Navbar } from "@/components/navbar"
import { Button } from "@/components/ui/button"
import { SupportInfo } from "@/components/support-info"
import { PlanCard } from "@/components/plans/plan-card"
import { EarningsCalculator } from "@/components/landing/earnings-calculator"
import { Faq, SectionHead, SiteFooter, Steps } from "@/components/landing/parts"
import { ExamPreview, ReportPreview, VideoPreview } from "@/components/landing/previews"
import { LighthouseStage } from "@/components/landing/stage"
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

                <section className="container mx-auto grid items-center gap-10 py-20 sm:py-28 lg:grid-cols-[1fr_1.35fr] lg:gap-16">
                    <div>
                        <h2 className="text-3xl font-bold leading-snug text-balance sm:text-4xl sm:leading-snug">اللي يصوّر شرحك، بياناته عليه</h2>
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
                            <h2 className="text-3xl font-bold leading-snug text-balance sm:text-4xl sm:leading-snug">امتحانك زي ما بتحطه على الورق</h2>
                            <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
                                الصق أسئلتك كلها مرة واحدة. الاختياري بيتصحح لوحده، والمقالي بيوصلك بالمعادلات وصور ورقة الطالب، وانت تحط الدرجة.
                            </p>
                            <div className="mt-8"><ExamPreview grading /></div>
                        </div>
                        <div>
                            <h2 className="text-3xl font-bold leading-snug text-balance sm:text-4xl sm:leading-snug">ولي الأمر يطمّن من موبايله</h2>
                            <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
                                ابعتله لينك فيه درجات ابنه وتقدمه. بيفتحه من غير ما يعمل حساب.
                            </p>
                            <div className="mt-8"><ReportPreview /></div>
                        </div>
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
                    <h2 className="text-3xl font-bold leading-snug text-balance sm:text-4xl sm:leading-snug">أسئلة المدرسين قبل التسجيل</h2>
                    <Faq
                        items={[
                            { q: "أستلم فلوسي إزاي؟", a: "بتطلب السحب من لوحة التحكم مرة كل 7 أيام، على إنستاباي أو محفظة موبايل أو حساب بنك. الإدارة بتراجع الطلب وبتحوّل المبلغ." },
                            { q: "طلابي هيدفعوا إزاي؟", a: "الطالب بيحوّل المبلغ ويرفع صورة التحويل، والرصيد بيتضاف لمحفظته بعد المراجعة. بعدها بيشترك في الكورس من رصيده." },
                            { q: "لو معرفش في التكنولوجيا؟", a: "جوه حسابك دليل بيشرح كل حاجة خطوة خطوة بأسماء الزراير، ولو وقفت في حاجة كلّم الدعم من نفس الصفحة." },
                            { q: "لازم أدفع اشتراك؟", a: `لأ. باقة ${PLANS.starter.name} مجانية، والعمولة ${FREE_RATE} من كل بيع. الباقات التانية بتقلل العمولة لما مبيعاتك تكبر.` },
                            { q: "المعامل الافتراضية بفلوس؟", a: <>لأ، المعامل الخمسة مجانية لكل الطلاب المسجلين. <Link href="/labs" className="inline-flex min-h-11 items-center font-semibold text-foreground underline underline-offset-4">شوف المعامل</Link></> },
                        ]}
                    />
                </section>

                <section className="px-2 pb-10 sm:px-[2.5%]">
                    <div className="rounded-3xl bg-[#ffd27a] px-5 py-12 text-[#0a1a2f] sm:px-12 sm:py-16 lg:flex lg:items-center lg:justify-between lg:gap-10">
                        <div>
                            <h2 className="text-3xl font-bold leading-snug sm:text-4xl">جاهز تنزّل أول كورس؟</h2>
                            <p className="mt-2 max-w-xl text-lg leading-relaxed">افتح حسابك دلوقتي، ولو عندك سؤال كلّمنا على واتساب.</p>
                        </div>
                        <div className="mt-7 flex flex-col gap-3 sm:flex-row lg:mt-0 lg:shrink-0">
                            <Button size="lg" className="h-14 bg-[#0a1a2f] px-7 text-lg font-bold text-white hover:bg-[#16324f]" asChild>
                                <Link href={SIGNUP}>افتح حساب مدرس مجاناً</Link>
                            </Button>
                            <SupportInfo type="phone" linkType="wa" className="inline-flex h-14 items-center justify-center gap-2 rounded-2xl border-2 border-[#0a1a2f]/40 px-7 text-lg font-semibold transition-colors hover:bg-[#0a1a2f]/10">
                                <MessageCircle className="h-5 w-5" aria-hidden /> كلّمنا على واتساب
                            </SupportInfo>
                        </div>
                    </div>
                </section>
            </main>
            <SiteFooter />
        </div>
    )
}
