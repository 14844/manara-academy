import { Suspense } from "react"
import type { Metadata } from "next"
import Link from "next/link"
import { AuthShell } from "@/components/auth/auth-shell"
import { KeepNextLink } from "@/components/auth/keep-next-link"
import { LoginForm } from "@/components/auth/login-form"

export const metadata: Metadata = { title: "تسجيل الدخول" }

export default function LoginPage() {
    return (
        <AuthShell title="أهلاً بيك تاني" subtitle="اكتب إيميلك وكلمة المرور علشان تكمّل.">
            {/* The form reads ?error= / ?next= from the address, so it needs its own boundary */}
            <Suspense fallback={<div className="h-64" />}>
                <LoginForm />
            </Suspense>
            <div className="mt-6 border-t pt-4 text-center">
                <p>
                    <span className="text-muted-foreground">ماعندكش حساب؟ </span>
                    <KeepNextLink href="/signup" className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">اعمل حساب جديد</KeepNextLink>
                </p>
                <Link href="/help" className="inline-flex min-h-11 items-center text-sm text-muted-foreground hover:text-foreground">محتاج مساعدة؟ افتح مركز المساعدة</Link>
            </div>
        </AuthShell>
    )
}
