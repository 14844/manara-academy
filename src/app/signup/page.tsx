import type { Metadata } from "next"
import Link from "next/link"
import { AuthShell } from "@/components/auth/auth-shell"
import { KeepNextLink } from "@/components/auth/keep-next-link"
import { SignupForm } from "@/components/auth/signup-form"

export const metadata: Metadata = { title: "إنشاء حساب" }

export default function SignupPage() {
    return (
        <AuthShell wide title="اعمل حساب جديد" subtitle="اختار مدرس أو طالب واكتب بياناتك. فريقنا بيراجع الحساب ويفعّله.">
            <SignupForm />
            <div className="mt-6 border-t pt-4 text-center">
                <p>
                    <span className="text-muted-foreground">عندك حساب؟ </span>
                    <KeepNextLink href="/login" className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">سجّل دخولك</KeepNextLink>
                </p>
                <Link href="/help" className="inline-flex min-h-11 items-center text-sm text-muted-foreground hover:text-foreground">محتاج مساعدة؟ افتح مركز المساعدة</Link>
            </div>
        </AuthShell>
    )
}
