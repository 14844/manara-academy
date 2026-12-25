import type { Metadata } from "next"
import { AuthShell } from "@/components/auth/auth-shell"
import { ResetPasswordForm } from "@/components/auth/reset-password-form"

// The address carries a one-time code: keep it out of search engines and out of the Referer header
export const metadata: Metadata = { title: "كلمة مرور جديدة", robots: { index: false, follow: false }, referrer: "no-referrer" }

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ code?: string | string[] }> }) {
    const { code } = await searchParams
    return (
        <AuthShell title="كلمة مرور جديدة" subtitle="اختار كلمة سهلة عليك تفتكرها وصعبة على غيرك.">
            <ResetPasswordForm code={typeof code === "string" ? code : ""} />
        </AuthShell>
    )
}
