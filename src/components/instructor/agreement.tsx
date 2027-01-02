"use client"

import { useState } from "react"
import Link from "next/link"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { AGREEMENT, AGREEMENT_VERSION, checkIdentity, cleanSignerName, type AgreementSection } from "@/lib/teacher-agreement"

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

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
    return (
        <div className="space-y-2">
            <Label htmlFor={id}>{label}</Label>
            {children}
        </div>
    )
}

/** Read, fill in the legal details, accept. The server stores the time and the exact text. */
export function AgreementForm({ onAccepted, children }: { onAccepted: () => void; children?: React.ReactNode }) {
    const [name, setName] = useState("")
    const [passport, setPassport] = useState(false)
    const [number, setNumber] = useState("")
    const [nationality, setNationality] = useState("")
    const [birth, setBirth] = useState("")
    const [address, setAddress] = useState("")
    const [read, setRead] = useState(false)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState("")

    const accept = async (e: React.FormEvent) => {
        e.preventDefault()
        setError("")
        if (!cleanSignerName(name)) return setError("اكتب اسمك بالكامل زي البطاقة (3 أسماء على الأقل)")
        const identity = { type: passport ? "passport" : "national_id", number, nationality, birth_date: birth, address }
        const checked = checkIdentity(identity)
        if (typeof checked === "string") return setError(checked)
        setBusy(true)
        try {
            const r = await fetch("/api/teacher-agreement", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version: AGREEMENT_VERSION, name, identity }) })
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
            <p className="mt-2 text-sm leading-6 text-muted-foreground">اقراها كويس، وبعدها اكتب بياناتك ووافق. هتقدر تنزّل نسختك PDF في أي وقت.</p>
            <div tabIndex={0} role="region" aria-label="نص الاتفاقية" className="mt-5 max-h-[50vh] overflow-y-auto rounded-xl bg-muted/40 p-4 sm:p-5">
                <AgreementText />
            </div>
            <form onSubmit={accept} className="mt-5 space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                    <Field id="signer" label={passport ? "اسمك بالكامل زي الجواز" : "اسمك بالكامل زي البطاقة"}>
                        <Input id="signer" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} autoComplete="name" className="h-11" />
                    </Field>
                    <Field id="signer-number" label={passport ? "رقم جواز السفر" : "الرقم القومي (14 رقم)"}>
                        <Input id="signer-number" dir="ltr" inputMode={passport ? "text" : "numeric"} value={number} onChange={(e) => setNumber(e.target.value)} maxLength={passport ? 20 : 18} autoComplete="off" className="h-11 text-right" />
                    </Field>
                    {passport && (
                        <>
                            <Field id="signer-nationality" label="الجنسية">
                                <Input id="signer-nationality" value={nationality} onChange={(e) => setNationality(e.target.value)} maxLength={40} className="h-11" />
                            </Field>
                            <Field id="signer-birth" label="تاريخ الميلاد">
                                <Input id="signer-birth" type="date" value={birth} onChange={(e) => setBirth(e.target.value)} className="h-11" />
                            </Field>
                        </>
                    )}
                    <div className="sm:col-span-2">
                        <Field id="signer-address" label={passport ? "عنوانك بالتفصيل" : "عنوانك زي البطاقة"}>
                            <Input id="signer-address" value={address} onChange={(e) => setAddress(e.target.value)} maxLength={200} autoComplete="street-address" className="h-11" />
                        </Field>
                    </div>
                </div>
                <p className="text-sm leading-6 text-muted-foreground">
                    رقمك وعنوانك بيظهروا لإدارة المنصة بس، وبنستخدمهم في العقد.{" "}
                    <button
                        type="button"
                        className="font-medium text-foreground underline underline-offset-4"
                        onClick={() => {
                            setPassport(!passport)
                            setNumber("")
                            setError("")
                        }}
                    >
                        {passport ? "معايا بطاقة مصرية" : "مش مصري؟ سجّل بجواز السفر"}
                    </button>
                </p>
                <label className="flex cursor-pointer items-center gap-3 text-sm">
                    <input type="checkbox" checked={read} onChange={(e) => setRead(e.target.checked)} className="h-5 w-5 shrink-0" />
                    بياناتي صحيحة، وقريت الاتفاقية وموافق على كل البنود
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
