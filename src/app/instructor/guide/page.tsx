import { GuideFeatures, GuideIdea, GuideSteps } from "@/components/instructor/platform-guide"

export default function InstructorGuidePage() {
    return (
        <div className="font-arabic space-y-6 max-w-6xl" dir="rtl">
            <div>
                <h1 className="text-2xl font-black">دليل المنصة</h1>
                <p className="text-sm text-muted-foreground">كل أدواتك، بتعمل إيه وهدفها إيه. ارجعله في أي وقت.</p>
            </div>
            <GuideIdea />
            <section className="space-y-3">
                <h2 className="font-black text-lg">تبدأ إزاي؟</h2>
                <GuideSteps />
            </section>
            <section className="space-y-3">
                <h2 className="font-black text-lg">أدواتك على المنصة</h2>
                <GuideFeatures />
            </section>
        </div>
    )
}
