"use client"

import type { ReactNode } from "react"
import { ShieldAlert } from "lucide-react"
import { useExamElsewhere } from "@/lib/exam-tab"

/** The exam is open in another tab: this one shows nothing else (a playing lesson stops) until it is handed in. */
export function ExamTabGate({ children }: { children: ReactNode }) {
    if (!useExamElsewhere()) return <>{children}</>
    return (
        <div className="flex min-h-dvh items-center justify-center p-6 text-center" role="status" dir="rtl">
            <div className="max-w-md space-y-4 rounded-3xl bg-card p-8 shadow-xl">
                <ShieldAlert className="mx-auto h-12 w-12 text-amber-600" aria-hidden />
                <h1 className="text-2xl font-black">امتحانك مفتوح في صفحة تانية</h1>
                <p className="leading-relaxed text-muted-foreground">ارجع لصفحة الامتحان وكمّل، الوقت شغال. الصفحة دي هتفتح لوحدها أول ما تسلّم.</p>
            </div>
        </div>
    )
}
