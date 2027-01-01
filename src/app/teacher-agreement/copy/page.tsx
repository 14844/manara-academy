"use client"

import { useEffect, useState } from "react"
import { Download, Loader2, TriangleAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { AgreementText } from "@/components/instructor/agreement"
import { proofFacts, signerFacts, type AgreementRecord } from "@/lib/teacher-agreement"

function Facts({ title, rows }: { title: string; rows: [string, string][] }) {
    return (
        <section className="rounded-2xl border p-5">
            <h2 className="font-bold">{title}</h2>
            <dl className="mt-3 space-y-2 text-sm">
                {rows.map(([k, v]) => (
                    <div key={k} className="flex flex-col gap-1 sm:flex-row sm:gap-4">
                        <dt className="shrink-0 text-muted-foreground sm:w-44">{k}</dt>
                        <dd className="min-w-0 font-medium [overflow-wrap:anywhere]">
                            <bdi>{v}</bdi>
                        </dd>
                    </div>
                ))}
            </dl>
        </section>
    )
}

/** The accepted copy, exactly as it was. The API decides who may read it: the teacher himself or a platform admin (?user=). */
export default function AgreementCopyPage() {
    const [data, setData] = useState<{ record: AgreementRecord; warnings: string[] } | null>(null)
    const [query, setQuery] = useState("")
    const [error, setError] = useState("")
    useEffect(() => {
        const user = new URLSearchParams(window.location.search).get("user")
        const q = user ? `&user=${encodeURIComponent(user)}` : ""
        setQuery(q)
        fetch(`/api/teacher-agreement?copy=1${q}`, { cache: "no-store" })
            .then(async (r) => {
                const d = await r.json().catch(() => ({}))
                if (r.ok) setData(d)
                else setError(d.error || "النسخة ما فتحتش")
            })
            .catch(() => setError("مشكلة في الاتصال، افتح الصفحة تاني"))
    }, [])

    if (!data) {
        return (
            <div className="flex min-h-dvh items-center justify-center p-6 text-center font-arabic text-muted-foreground" role="status">
                {error || <Loader2 className="h-6 w-6 animate-spin" aria-label="بنحمّل النسخة" />}
            </div>
        )
    }
    const { record, warnings } = data
    return (
        <main dir="rtl" className="mx-auto max-w-3xl space-y-5 p-5 pb-28 font-arabic sm:p-10 sm:pb-28">
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-black">اتفاقية المدرس</h1>
                    <p className="mt-1 text-sm text-muted-foreground">أكاديمية المنارة، نسخة من الموافقة المسجلة</p>
                </div>
                <Button className="h-11 gap-2 rounded-xl px-5 font-bold" asChild>
                    <a href={`/api/teacher-agreement?pdf=1${query}`} download>
                        <Download className="h-4 w-4" /> نزّل العقد PDF
                    </a>
                </Button>
            </div>
            {warnings.map((w) => (
                <p key={w} className="flex items-start gap-3 rounded-2xl bg-amber-500/10 p-4 text-sm font-medium text-amber-800 dark:text-amber-300">
                    <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {w}
                </p>
            ))}
            <Facts title="بيانات المدرس" rows={signerFacts(record)} />
            <Facts title="سجل الموافقة" rows={proofFacts(record)} />
            <div className="pt-3">
                <AgreementText sections={record.text} />
            </div>
        </main>
    )
}
