import type { Metadata } from "next"
import { Navbar } from "@/components/navbar"
import { AgreementText } from "@/components/instructor/agreement"
import { AGREEMENT_VERSION } from "@/lib/teacher-agreement"

export const metadata: Metadata = { title: "اتفاقية المدرس", description: "الاتفاقية بين المدرس وأكاديمية المنارة: العمولة، السحب، ملكية المحتوى، والاسترجاع." }

export default function TeacherAgreementPage() {
    return (
        <div className="flex min-h-screen flex-col bg-muted/10">
            <Navbar />
            <main className="container mx-auto max-w-3xl flex-1 py-12">
                <h1 className="text-3xl font-black">اتفاقية المدرس</h1>
                <p className="mt-2 text-sm text-muted-foreground">
                    نسخة <span dir="ltr">{AGREEMENT_VERSION}</span>. المدرس بيوافق عليها قبل تفعيل حسابه.
                </p>
                <div className="mt-8 rounded-2xl border bg-card p-5 sm:p-8">
                    <AgreementText />
                </div>
            </main>
        </div>
    )
}
