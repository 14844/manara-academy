"use client"

import { useState } from "react"
import { Loader2, MailCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

export function ForgotPasswordForm() {
    const [email, setEmail] = useState("")
    const [sentTo, setSentTo] = useState("")
    const [error, setError] = useState("")
    const [busy, setBusy] = useState(false)

    async function submit(e: React.FormEvent) {
        e.preventDefault()
        setBusy(true)
        setError("")
        try {
            const res = await fetch("/api/auth/forgot-password", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email }),
            })
            const data = await res.json().catch(() => ({}))
            if (res.ok) setSentTo(email.trim())
            else setError(data.error || "حصلت مشكلة، حاول تاني")
        } catch {
            setError("مفيش اتصال بالإنترنت. اتأكد من الشبكة وحاول تاني.")
        } finally {
            setBusy(false)
        }
    }

    if (sentTo) {
        return (
            <div role="status" className="space-y-4">
                <div className="rounded-2xl bg-emerald-50 p-5 text-emerald-900 dark:bg-emerald-500/10 dark:text-emerald-100">
                    <MailCheck className="mb-3 h-7 w-7" aria-hidden />
                    <p className="font-bold">بص على إيميلك</p>
                    <p className="mt-1 leading-relaxed">
                        لو <span dir="ltr" className="break-all font-semibold">{sentTo}</span> متسجل عندنا، هيوصلك لينك تختار منه كلمة مرور جديدة.
                    </p>
                </div>
                <ul className="list-disc space-y-1.5 pr-5 text-sm leading-relaxed text-muted-foreground">
                    <li>مش لاقي الرسالة؟ بص في الرسايل المزعجة (Spam).</li>
                    <li>لو إنت عضو في تيم مدرس، اطلب كلمة مرور جديدة من المدرس.</li>
                </ul>
                <Button type="button" variant="ghost" className="h-11 w-full" onClick={() => setSentTo("")}>
                    كتبت الإيميل غلط
                </Button>
            </div>
        )
    }

    return (
        <form onSubmit={submit} className="space-y-4">
            <div className="space-y-2">
                <Label htmlFor="forgot-email">البريد الإلكتروني</Label>
                <Input
                    id="forgot-email"
                    type="email"
                    required
                    autoComplete="email"
                    placeholder="example@mail.com"
                    dir="ltr"
                    className="h-12"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    aria-describedby={error ? "forgot-error" : undefined}
                />
                {error && <p id="forgot-error" role="alert" className="text-sm text-destructive">{error}</p>}
            </div>
            <Button type="submit" className="h-12 w-full text-base font-bold" disabled={busy}>
                {busy && <Loader2 className="ml-2 h-4 w-4 animate-spin" />}
                ابعتلي اللينك
            </Button>
        </form>
    )
}
