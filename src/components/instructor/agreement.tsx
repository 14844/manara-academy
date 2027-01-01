"use client"

import { useState } from "react"
import Link from "next/link"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { AGREEMENT, AGREEMENT_VERSION, cleanSignerName, type AgreementSection } from "@/lib/teacher-agreement"

export function AgreementText({ sections = AGREEMENT }: { sections?: AgreementSection[] }) {
    return (
        <ol className="space-y-6">
            {sections.map((s, i) => (
                <li key={s.title} className="break-inside-avoid">
                    <h2 className="text-base font-bold">
                        {i + 1}. {s.title}
                    </h2>
                    <ul className="mt-2 list-disc space-y-1.5 ps-5 text-sm leading-7 text-muted-foreground print:text-black">
                        {s.items.map((t) => (
                            <li key={t}>{t}</li>
                        ))}
                    </ul>
                </li>
            ))}
        </ol>
    )
}

/** Read, write the full name, accept. The server stores the time and the exact text. */
export function AgreementForm({ onAccepted, children }: { onAccepted: () => void; children?: React.ReactNode }) {
    const [name, setName] = useState("")
    const [read, setRead] = useState(false)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState("")

    const accept = async (e: React.FormEvent) => {
        e.preventDefault()
        setError("")
        if (!cleanSignerName(name)) return setError("اكتب اسمك بالكامل زي البطاقة (3 أسماء على الأقل)")
        setBusy(true)
        try {
            const r = await fetch("/api/teacher-agreement", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version: AGREEMENT_VERSION, name }) })
            const d = await r.json().catch(() => ({}))
            if (!r.ok) throw new Error(d.error || "الموافقة ما اتسجلتش، جرّب تاني")
            onAccepted()
        } catch (err: any) {
            setError(err instanceof TypeError ? "مشكلة في الاتصال، جرّب تاني" : err.message)
        } finally {
            setBusy(false)
        }
    }

    return (
        <div dir="rtl" className="mx-auto w-full max-w-3xl rounded-2xl border bg-card p-5 text-start font-arabic sm:p-8">
            <h1 className="text-2xl font-black">اتفاقية المدرس</h1>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">اقراها كويس، وبعدها اكتب اسمك ووافق. هتقدر تفتح نسختك في أي وقت.</p>
            <div tabIndex={0} role="region" aria-label="نص الاتفاقية" className="mt-5 max-h-[50vh] overflow-y-auto rounded-xl bg-muted/40 p-4 sm:p-5">
                <AgreementText />
            </div>
            <form onSubmit={accept} className="mt-5 space-y-4">
                <div className="space-y-2">
                    <Label htmlFor="signer">اسمك بالكامل زي البطاقة</Label>
                    <Input id="signer" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} autoComplete="name" className="h-11" aria-invalid={!!error} aria-describedby={error ? "signer-error" : undefined} />
                </div>
                <label className="flex cursor-pointer items-center gap-3 text-sm">
                    <input type="checkbox" checked={read} onChange={(e) => setRead(e.target.checked)} className="h-5 w-5 shrink-0" />
                    قريت الاتفاقية وموافق على كل البنود
                </label>
                {error && (
                    <p id="signer-error" role="alert" className="text-sm font-medium text-rose-600 dark:text-rose-400">
                        {error}
                    </p>
                )}
                <div className="flex flex-wrap items-center gap-3">
                    <Button type="submit" className="h-11 rounded-xl px-6 font-bold" disabled={!read || busy}>
                        {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                        أوافق على الاتفاقية
                    </Button>
                    {children}
                </div>
            </form>
        </div>
    )
}

/** Shown instead of the teacher area until he accepts. His money is never behind it: the wallet stays open. */
export function AgreementScreen({ onAccepted }: { onAccepted: () => void }) {
    return (
        <div className="min-h-dvh bg-muted/30 px-4 pb-28 pt-8">
            <AgreementForm onAccepted={onAccepted}>
                <Button variant="ghost" asChild className="h-11 rounded-xl">
                    <Link href="/instructor/withdrawals">المحفظة والسحب</Link>
                </Button>
                <Button variant="ghost" asChild className="h-11 rounded-xl text-muted-foreground">
                    <Link href="/logout">تسجيل الخروج</Link>
                </Button>
            </AgreementForm>
        </div>
    )
}
