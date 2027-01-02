import { Clock } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

export function daysLabel(n: number) {
    return n <= 1 ? "أقل من يوم" : n === 2 ? "يومين" : `${n} أيام`
}

/** When the teacher can ask for the next withdrawal (one request every 7 days, enforced by the request API). */
export function NextWithdrawalCard({ pendingAmount, remainingDays, nextDate }: { pendingAmount: number | null; remainingDays: number; nextDate: string }) {
    const pending = pendingAmount !== null
    const waiting = remainingDays > 0
    return (
        <Card className="border-zinc-200/60 shadow-md">
            <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-sm font-bold text-muted-foreground">
                    <Clock className="h-4 w-4" aria-hidden /> السحب الجاي
                </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
                <p className="text-2xl font-black">{waiting ? `فاضل ${daysLabel(remainingDays)}` : pending ? "طلبك بيتراجع" : "متاح دلوقتي"}</p>
                {waiting && (
                    <div className="grid grid-cols-7 gap-1.5" role="img" aria-label={`فاضل ${daysLabel(remainingDays)} من 7 أيام`}>
                        {Array.from({ length: 7 }, (_, i) => (
                            <span key={i} className={`h-2.5 rounded-full ${i < 7 - remainingDays ? "bg-primary" : "bg-muted"}`} />
                        ))}
                    </div>
                )}
                <div className="space-y-1 text-sm leading-relaxed text-muted-foreground">
                    {pending && <p>طلب بمبلغ {pendingAmount.toLocaleString("en-US")} ج.م مستني موافقة الإدارة.</p>}
                    {waiting ? <p>تقدر تطلب السحب من {nextDate}{pending ? "، بعد ما الطلب الحالي يخلص" : ""}.</p> : !pending && <p>مسموح بطلب واحد كل 7 أيام.</p>}
                </div>
            </CardContent>
        </Card>
    )
}