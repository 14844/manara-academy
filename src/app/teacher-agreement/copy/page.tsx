"use client"

import { useEffect, useState } from "react"
import { Loader2, Printer } from "lucide-react"
import { Button } from "@/components/ui/button"
import { AgreementText } from "@/components/instructor/agreement"

/** The accepted copy, exactly as it was. The API decides who may read it: the teacher himself or a platform admin (?user=). */
export default function AgreementCopyPage() {
    const [record, setRecord] = useState<any>(null)
    const [error, setError] = useState("")
    useEffect(() => {
        const user = new URLSearchParams(window.location.search).get("user")
        fetch(`/api/teacher-agreement?${new URLSearchParams({ copy: "1", ...(user ? { user } : {}) })}`, { cache: "no-store" })
            .then(async (r) => {
                const d = await r.json().catch(() => ({}))
                if (r.ok) setRecord(d.record)
                else setError(d.error || "النسخة ما فتحتش")
            })
            .catch(() => setError("مشكلة في الاتصال، افتح الصفحة تاني"))
    }, [])

    if (!record) {
        return (
            <div className="flex min-h-dvh items-center justify-center p-6 text-center font-arabic text-muted-foreground" role="status">
                {error || <Loader2 className="h-6 w-6 animate-spin" aria-label="بنحمّل النسخة" />}
            </div>
        )
    }
    const facts: [string, string][] = [
        ["اسم الموقّع", record.signed_name],
        ["اسم الحساب", record.account_name],
        ["الإيميل", record.email],
        ["الموبايل", record.phone],
        ["وقت الموافقة", new Date(record.accepted_at).toLocaleString("ar-EG", { dateStyle: "long", timeStyle: "medium", timeZone: "Africa/Cairo" }) + " بتوقيت القاهرة"],
        ["نسخة الاتفاقية", record.version],
        ["عنوان الإنترنت (IP)", record.ip],
        ["الجهاز", record.user_agent],
        ["بصمة النص (SHA-256)", record.text_sha256],
    ]
    return (
        <main dir="rtl" className="mx-auto max-w-3xl p-5 font-arabic sm:p-10">
            <div className="flex items-start justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-black">اتفاقية المدرس</h1>
                    <p className="mt-1 text-sm text-muted-foreground">أكاديمية المنارة، نسخة من الموافقة المسجلة</p>
                </div>
                <Button variant="secondary" className="gap-2 rounded-xl print:hidden" onClick={() => window.print()}>
                    <Printer className="h-4 w-4" /> اطبع أو احفظ PDF
                </Button>
            </div>
            <dl className="my-6 space-y-2 rounded-2xl border p-5 text-sm">
                {facts.filter(([, v]) => v).map(([k, v]) => (
                    <div key={k} className="flex flex-col gap-1 sm:flex-row sm:gap-4">
                        <dt className="shrink-0 text-muted-foreground sm:w-44">{k}</dt>
                        <dd className="min-w-0 break-all font-medium">
                            <bdi>{v}</bdi>
                        </dd>
                    </div>
                ))}
            </dl>
            <AgreementText sections={record.text} />
        </main>
    )
}
