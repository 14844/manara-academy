"use client"

import { Navbar } from "@/components/navbar"
import { Button } from "@/components/ui/button"
import { ShieldCheck, Clock, LogOut, FlaskConical } from "lucide-react"
import Link from "next/link"
import { signOut } from "firebase/auth"
import { auth } from "@/lib/firebase/config"
import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import { AgreementForm } from "@/components/instructor/agreement"

export default function PendingApprovalPage() {
    const router = useRouter()
    // a teacher accepts the agreement here first; the admin can't activate the account before it
    const [state, setState] = useState<{ teacher: boolean; accepted: boolean } | null>(null)
    useEffect(() => {
        fetch("/api/teacher-agreement", { cache: "no-store" })
            .then((r) => (r.ok ? r.json() : null))
            .then((d) => d && setState(d))
            .catch(() => {})
    }, [])

    const handleSignOut = async () => {
        await signOut(auth)
        await fetch('/api/auth/session', { method: 'DELETE' })
        router.push("/login")
    }

    if (state?.teacher && !state.accepted) {
        return (
            <div className="flex min-h-screen flex-col font-arabic">
                <Navbar />
                <main className="flex-1 px-4 pb-28 pt-8">
                    <p className="mx-auto mb-4 max-w-3xl text-sm text-muted-foreground">حسابك اتعمل. فاضل توافق على الاتفاقية، وبعدها الإدارة تراجع الحساب وتفعّله.</p>
                    <AgreementForm onAccepted={() => setState({ teacher: true, accepted: true })}>
                        <Button variant="ghost" className="h-11 rounded-xl text-muted-foreground" onClick={handleSignOut}>تسجيل الخروج</Button>
                    </AgreementForm>
                </main>
            </div>
        )
    }

    return (
        <div className="flex min-h-screen flex-col font-arabic">
            <Navbar />
            <main className="flex-1 flex items-center justify-center p-4">
                <div className="max-w-md w-full text-center space-y-8 p-8 bg-card border rounded-2xl shadow-xl animate-in zoom-in duration-300">
                    <div className="relative mx-auto w-24 h-24 bg-primary/10 rounded-full flex items-center justify-center">
                        <Clock className="h-12 w-12 text-primary animate-pulse" />
                        <ShieldCheck className="absolute -bottom-1 -right-1 h-8 w-8 text-primary bg-background rounded-full p-1 border-2" />
                    </div>

                    <div className="space-y-4">
                        <h1 className="text-3xl font-black text-foreground">أهلاً بيك في المنارة 👋</h1>
                        <p className="text-muted-foreground leading-relaxed">
                            {state?.teacher
                                ? "موافقتك على الاتفاقية اتسجلت. الإدارة بتراجع حسابك دلوقتي وهتفعّله."
                                : "حسابك اتعمل! لحد ما الإدارة تفعّل باقي مميزات المنصة، تقدر تدخل المعامل الافتراضية وتجرّب كل التجارب دلوقتي."}
                        </p>
                    </div>

                    <div className="p-4 bg-muted/50 rounded-lg text-sm text-right space-y-2">
                        <p className="font-bold text-primary">لماذا يتم مراجعة الحساب؟</p>
                        <ul className="list-disc list-inside space-y-1 text-muted-foreground mr-2">
                            <li>للتأكد من صحة البيانات المسجلة.</li>
                            <li>للحفاظ على أمان وخصوصية مجتمعنا التعليمي.</li>
                            <li>لمنع الحسابات الوهمية وضمان جودة الخدمة.</li>
                        </ul>
                    </div>

                    <div className="flex flex-col gap-3">
                        {state?.teacher ? (
                            <Button size="lg" variant="secondary" className="w-full font-bold" asChild>
                                <Link href="/teacher-agreement/copy" target="_blank">افتح نسختك من الاتفاقية</Link>
                            </Button>
                        ) : (
                            <Button size="lg" className="w-full gap-2 font-bold" asChild>
                                <Link href="/labs"><FlaskConical className="h-5 w-5" />ادخل المعامل الافتراضية</Link>
                            </Button>
                        )}
                        <Button variant="outline" className="w-full gap-2" onClick={handleSignOut}>
                            <LogOut className="h-4 w-4" />
                            تسجيل الخروج والعودة لاحقاً
                        </Button>
                        <Button variant="ghost" asChild>
                            <Link href="/about">تعرف أكثر على المنصة</Link>
                        </Button>
                    </div>
                </div>
            </main>
        </div>
    )
}
