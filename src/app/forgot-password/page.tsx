import type { Metadata } from "next"
import Link from "next/link"
import { AuthShell } from "@/components/auth/auth-shell"
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form"

export const metadata: Metadata = { title: "نسيت كلمة المرور" }

export default function ForgotPasswordPage() {
    return (
        <AuthShell title="نسيت كلمة المرور؟" subtitle="اكتب إيميلك وهنبعتلك لينك تختار منه كلمة مرور جديدة.">
            <ForgotPasswordForm />
            <div className="mt-6 border-t pt-4 text-center">
                <Link href="/login" className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">ارجع لتسجيل الدخول</Link>
            </div>
        </AuthShell>
    )
}
