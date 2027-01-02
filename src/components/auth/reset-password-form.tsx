"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { signOut } from "firebase/auth"
import { CheckCircle2, Eye, EyeOff, Loader2, TimerOff } from "lucide-react"
import { auth } from "@/lib/firebase/config"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

type State = "checking" | "form" | "expired" | "limit" | "done"

const call = async (body: object) => {
    const res = await fetch("/api/auth/reset-password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
    return { ok: res.ok, data: await res.json().catch(() => ({})) }
}

export function ResetPasswordForm({ code }: { code: string }) {
    const [state, setState] = useState<State>("checking")
    const [email, setEmail] = useState("")
    const [password, setPassword] = useState("")
    const [again, setAgain] = useState("")
    const [show, setShow] = useState(false)
    const [error, setError] = useState("")
    const [busy, setBusy] = useState(false)

    useEffect(() => {
        let live = true
        call({ code }).then(({ ok, data }) => {
            if (!live) return
            if (ok) { setEmail(data.email); setState("form") }
            else { setError(data.expired ? "" : data.error || ""); setState(data.limit ? "limit" : "expired") }
        }).catch(() => { if (live) { setError("مفيش اتصال بالإنترنت. افتح اللينك تاني."); setState("expired") } })
        return () => { live = false }
    }, [code])

    async function submit(e: React.FormEvent) {
        e.preventDefault()
        if (password.length < 8) return setError("كلمة المرور لازم تكون 8 حروف أو أكتر")
        if (password !== again) return setError("الكلمتين مش زي بعض")
        setBusy(true)
        setError("")
        try {
            const { ok, data } = await call({ code, password })
            if (!ok) {
                if (data.expired) setState("expired")
                else if (data.limit) { setError(data.error); setState("limit") }
                else setError(data.error || "حصلت مشكلة، حاول تاني")
                return
            }
            // every old session is closed, this browser's too
            await signOut(auth).catch(() => {})
            await fetch("/api/auth/session", { method: "DELETE" }).catch(() => {})
            setState("done")
        } catch {
            setError("مفيش اتصال بالإنترنت. اتأكد من الشبكة وحاول تاني.")
        } finally {
            setBusy(false)
        }
    }

    if (state === "checking") {
        return <div role="status" className="flex items-center gap-3 py-8 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" aria-hidden /> بنتأكد من اللينك</div>
    }

    if (state === "expired") {
        return (
            <div className="space-y-4">
                <div role="alert" className="rounded-2xl bg-amber-50 p-5 text-amber-900 dark:bg-amber-500/10 dark:text-amber-100">
                    <TimerOff className="mb-3 h-7 w-7" aria-hidden />
                    <p className="font-bold">{error || "اللينك انتهى أو اتستخدم قبل كده"}</p>
                    {!error && <p className="mt-1 leading-relaxed">اللينك بيشتغل لمدة ساعة ولمرة واحدة. اطلب واحد جديد.</p>}
                </div>
                <Button asChild className="h-12 w-full text-base font-bold"><Link href="/forgot-password">اطلب لينك جديد</Link></Button>
            </div>
        )
    }

    if (state === "limit") {
        return (
            <div className="space-y-4">
                <div role="alert" className="rounded-2xl bg-amber-50 p-5 text-amber-900 dark:bg-amber-500/10 dark:text-amber-100">
                    <TimerOff className="mb-3 h-7 w-7" aria-hidden />
                    <p className="font-bold">مش هينفع نغيّرها دلوقتي</p>
                    <p className="mt-1 leading-relaxed">{error}</p>
                </div>
                <Button asChild className="h-12 w-full text-base font-bold"><Link href="/login">ادخل بكلمة المرور الحالية</Link></Button>
            </div>
        )
    }

    if (state === "done") {
        return (
            <div className="space-y-4">
                <div role="status" className="rounded-2xl bg-emerald-50 p-5 text-emerald-900 dark:bg-emerald-500/10 dark:text-emerald-100">
                    <CheckCircle2 className="mb-3 h-7 w-7" aria-hidden />
                    <p className="font-bold">كلمة المرور اتغيرت</p>
                    <p className="mt-1 leading-relaxed">حسابك خرج من كل الأجهزة. ادخل بكلمة المرور الجديدة.</p>
                </div>
                <Button asChild className="h-12 w-full text-base font-bold"><Link href="/login">سجّل دخولك</Link></Button>
            </div>
        )
    }

    return (
        <form onSubmit={submit} className="space-y-4">
            {/* lets the browser save the new password under the right account */}
            <input type="email" autoComplete="username" value={email} readOnly hidden />
            <p className="text-sm text-muted-foreground">الحساب: <span dir="ltr" className="break-all font-semibold text-foreground">{email}</span></p>
            <div className="space-y-2">
                <Label htmlFor="new-password">كلمة المرور الجديدة</Label>
                <div className="relative">
                    <Input id="new-password" type={show ? "text" : "password"} autoComplete="new-password" required dir="ltr" className="h-12 pr-12" value={password} onChange={(e) => setPassword(e.target.value)} aria-describedby="password-hint" />
                    <button type="button" onClick={() => setShow(!show)} aria-label={show ? "اخفي كلمة المرور" : "اظهر كلمة المرور"} className="absolute right-0 top-0 flex h-12 w-12 items-center justify-center text-muted-foreground hover:text-foreground">
                        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                </div>
                <p id="password-hint" className="text-sm text-muted-foreground">8 حروف أو أكتر، ومتستخدمهاش في مكان تاني.</p>
            </div>
            <div className="space-y-2">
                <Label htmlFor="again-password">اكتبها تاني</Label>
                <Input id="again-password" type={show ? "text" : "password"} autoComplete="new-password" required dir="ltr" className="h-12" value={again} onChange={(e) => setAgain(e.target.value)} />
            </div>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <Button type="submit" className="h-12 w-full text-base font-bold" disabled={busy}>
                {busy && <Loader2 className="ml-2 h-4 w-4 animate-spin" />}
                احفظ كلمة المرور
            </Button>
        </form>
    )
}
