import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { Navbar } from "@/components/navbar"
import { Button } from "@/components/ui/button"
import { Faq, SectionHead, SiteFooter, Steps } from "@/components/landing/parts"
import { ExamPreview, VideoPreview } from "@/components/landing/previews"
import { MoleculeStage } from "@/components/landing/stage"
import { virtualLabs, type Subject } from "@/lib/labs-data"

const TITLE = "ذاكر بالفيديو والمعامل الافتراضية | أكاديمية المنارة"
const DESCRIPTION = "كورسات فيديو لطلاب المدارس في مصر، امتحانات بتوريك غلطك، و5 معامل ثلاثية الأبعاد مجانية في الفيزياء والكيمياء والرياضيات والفضاء."

export const metadata: Metadata = {
    title: { absolute: TITLE },
    description: DESCRIPTION,
    openGraph: { title: TITLE, description: DESCRIPTION, url: "/students", locale: "ar_EG", type: "website" },
}

const SUBJECTS: Record<Subject, string> = { physics: "فيزياء", chemistry: "كيمياء", math: "رياضيات", astronomy: "فضاء" }

export default function StudentsPage() {
    return (
        <div className="flex min-h-dvh flex-col overflow-x-clip bg-background">
            <Navbar />
            <main className="flex-1">
                <section className="px-2 pt-4 sm:px-[2.5%] sm:pt-7">
                    <div className="grid gap-8 rounded-3xl bg-[linear-gradient(#101011,#232326)] px-5 py-10 text-white sm:px-10 sm:py-14 lg:min-h-[max(36rem,calc(100dvh-8.5rem))] lg:grid-cols-[1.1fr_1fr] lg:items-center lg:gap-14 lg:px-16">
                        <div>
                            <h1 className="text-[2.6rem] font-bold leading-[1.25] text-balance sm:text-6xl sm:leading-[1.2] xl:text-7xl xl:leading-[1.2]">
                                افهمها بإيدك قبل ما تحفظها
                            </h1>
                            <p className="mt-5 max-w-xl text-lg leading-relaxed text-white/80 sm:text-xl sm:leading-relaxed">
                                شرح فيديو من مدرس انت اخترته، وامتحانات بتوريك غلطك فين، ومعامل 3D تجرب فيها بنفسك من موبايلك.
                            </p>
                            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                                <Button size="lg" className="h-14 bg-[#ffd27a] px-7 text-lg font-bold text-neutral-950 hover:bg-[#ffdf9e]" asChild>
                                    <Link href="/courses">شوف الكورسات</Link>
                                </Button>
                                <Button size="lg" variant="outline" className="h-14 border-white/35 bg-transparent px-7 text-lg font-semibold text-white hover:bg-white/15 hover:text-white dark:border-white/35 dark:bg-transparent dark:hover:bg-white/15" asChild>
                                    <Link href="/labs">جرّب معمل</Link>
                                </Button>
                            </div>
                        </div>
                        <div>
                            <p className="text-center text-sm font-semibold text-[#ffd27a]">لِفّ الجزيء بإيدك</p>
                            <MoleculeStage />
                        </div>
                    </div>
                </section>

                <section className="container mx-auto grid items-center gap-10 py-20 sm:py-28 lg:grid-cols-[1.35fr_1fr] lg:gap-16">
                    <div className="lg:order-2">
                        <h2 className="text-3xl font-bold leading-snug text-balance sm:text-4xl sm:leading-snug">الفيديو بيسألك وانت بتتفرج</h2>
                        <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
                            المدرس بيحط أسئلة في نص الشرح، فتعرف انت فاهم ولا سرحت. والدروس مترتبة، وكل درس معاه ملفاته.
                        </p>
                    </div>
                    <VideoPreview question />
                </section>

                <section className="bg-muted/50 py-20 sm:py-28">
                    <div className="container mx-auto grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
                        <div>
                            <h2 className="text-3xl font-bold leading-snug text-balance sm:text-4xl sm:leading-snug">حِل بالطريقة اللي تريحك</h2>
                            <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
                                اكتب المعادلة بزرار، أو حِل على ورقة وصوّرها لو المدرس سامح. إجاباتك بتتحفظ وانت بتكتب، وبعد التصحيح بتراجع كل سؤال.
                            </p>
                        </div>
                        <ExamPreview />
                    </div>
                </section>

                <section className="container mx-auto py-20 sm:py-28">
                    <SectionHead title="5 معامل في جيبك، مجاناً">افتح أي معمل وجرّبه دقيقتين من غير حساب. وبعد ما تسجّل، كلهم مفتوحين ليك.</SectionHead>
                    <ul className="border-t">
                        {virtualLabs.map((lab) => (
                            <li key={lab.id} className="border-b">
                                <Link href={lab.id === "space" ? "/labs/space" : `/labs/${lab.id}`} className="group grid gap-x-8 gap-y-1 rounded-xl py-5 transition-colors hover:bg-muted/60 sm:px-4 md:grid-cols-[6rem_18rem_1fr_auto] md:items-center">
                                    <span className="text-sm font-semibold text-muted-foreground">{SUBJECTS[lab.subject]}</span>
                                    <span className="text-lg font-bold leading-snug">{lab.title}</span>
                                    <span className="line-clamp-2 text-sm leading-relaxed text-muted-foreground">{lab.description}</span>
                                    <ArrowLeft className="hidden h-5 w-5 transition-transform motion-safe:group-hover:-translate-x-1 md:block" aria-hidden />
                                </Link>
                            </li>
                        ))}
                    </ul>
                </section>

                <section className="border-t py-20 sm:py-28">
                    <div className="container mx-auto">
                        <SectionHead title="ابدأ مذاكرة إزاي؟" />
                        <Steps
                            items={[
                                { title: "اعمل حسابك", text: "سجّل ببياناتك وصفك الدراسي، وفريق المنارة بيراجع الحساب ويفعّله." },
                                { title: "اشحن محفظتك", text: "حوّل المبلغ وارفع صورة التحويل، والرصيد بيتضاف بعد المراجعة." },
                                { title: "اشترك وذاكر", text: "اختار الكورس واشترك من رصيدك، وابدأ أول درس على طول." },
                            ]}
                        />
                    </div>
                </section>

                <section className="container mx-auto grid gap-8 pb-20 sm:pb-28 lg:grid-cols-[1fr_1.6fr] lg:gap-16">
                    <h2 className="text-3xl font-bold leading-snug text-balance sm:text-4xl sm:leading-snug">أسئلة بتتكرر</h2>
                    <Faq
                        items={[
                            { q: "ينفع أذاكر من الموبايل؟", a: "أيوه، الفيديوهات والامتحانات والمعامل كلها بتشتغل من متصفح الموبايل من غير ما تنزّل حاجة." },
                            { q: "ينفع أفتح حسابي على جهازين؟", a: "الحساب بيشتغل على جهاز واحد في نفس الوقت. لو دخلت من جهاز تاني، الأول بيخرج لوحده." },
                            { q: "أهلي يقدروا يتابعوني؟", a: "المدرس يقدر يبعت لولي أمرك لينك فيه درجاتك وتقدمك." },
                            { q: "ينفع أسترجع فلوسي؟", a: <>الشروط كلها مكتوبة في <Link href="/refund" className="font-semibold text-foreground underline underline-offset-4">سياسة الاسترجاع</Link>.</> },
                        ]}
                    />
                </section>

                <section className="px-2 pb-10 sm:px-[2.5%]">
                    <div className="rounded-3xl bg-[linear-gradient(#101011,#232326)] px-5 py-12 text-white sm:px-12 sm:py-16 lg:flex lg:items-center lg:justify-between lg:gap-10">
                        <div>
                            <h2 className="text-3xl font-bold leading-snug sm:text-4xl">أول درس مستنيك</h2>
                            <p className="mt-2 max-w-xl text-lg leading-relaxed">اعمل حسابك مجاناً، وابدأ بالمعامل لحد ما تختار كورسك.</p>
                        </div>
                        <Button size="lg" className="mt-7 h-14 w-full bg-[#ffd27a] px-8 text-lg font-bold text-neutral-950 hover:bg-[#ffdf9e] sm:w-auto lg:mt-0" asChild>
                            <Link href="/signup">اعمل حساب طالب</Link>
                        </Button>
                    </div>
                </section>
            </main>
            <SiteFooter />
        </div>
    )
}
