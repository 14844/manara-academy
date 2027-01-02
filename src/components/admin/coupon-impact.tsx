import { computeSaleSplit, formatRate, PLAN_LIST } from "@/lib/plans"
import { cn } from "@/lib/utils"

const money = (n: number) => `${Math.abs(Math.round(n * 100) / 100).toLocaleString("en-US")} ج.م`

/** What the platform keeps from one sale with a platform coupon, on each teacher plan. */
export function couponImpact(price: number, percent: number) {
    return PLAN_LIST.map((plan) => ({
        plan,
        net: computeSaleSplit({
            listPrice: price,
            discountAmount: (price * percent) / 100,
            couponSource: "platform",
            commissionRate: plan.commissionRate,
        }).platformNet,
    }))
}

export function CouponImpact({ price, basis, percent, maxUses, accepted, onAccept }: {
    price: number
    /** where the price comes from: the chosen course, the most expensive course, or a made-up example (no courses yet) */
    basis: "course" | "top" | "example"
    percent: number
    maxUses: number
    accepted: boolean
    onAccept: (v: boolean) => void
}) {
    const rows = couponImpact(price, percent)
    const worst = Math.min(...rows.map((r) => r.net))
    return (
        <div className={cn("space-y-3 rounded-xl p-4 text-sm", worst < 0 ? "bg-rose-50 dark:bg-rose-500/10" : "bg-emerald-50 dark:bg-emerald-500/10")}>
            <p className="font-bold">نصيب المنصة من البيعة الواحدة</p>
            <p className="text-xs leading-relaxed text-muted-foreground">
                {{ course: "سعر الكورس", top: "محسوبة على أغلى كورس:", example: "مثال على كورس بـ" }[basis]} {money(price)}، والطالب هيدفع {money(price - (price * percent) / 100)}.
            </p>
            <ul className="space-y-1.5">
                {rows.map(({ plan, net }) => (
                    <li key={plan.id} className="flex items-center justify-between gap-3">
                        <span>مدرس على {plan.name} ({formatRate(plan.commissionRate)})</span>
                        <span className={cn("shrink-0 font-bold", net < 0 ? "text-rose-700 dark:text-rose-300" : "text-emerald-700 dark:text-emerald-300")}>
                            {net < 0 ? `خسارة ${money(net)}` : net === 0 ? "من غير مكسب" : `مكسب ${money(net)}`}
                        </span>
                    </li>
                ))}
            </ul>
            {worst < 0 && (
                <>
                    <p className="leading-relaxed text-rose-800 dark:text-rose-200">
                        {basis !== "course" ? "لو كل الاستخدامات كانت بالسعر ده" : "لو الكوبون اتستخدم كله"} ({maxUses.toLocaleString("en-US")} مرة)، ممكن المنصة تدفع من جيبها لحد <b>{money(worst * maxUses)}</b>.
                    </p>
                    <label className="flex min-h-11 cursor-pointer items-center gap-2.5 font-bold">
                        <input type="checkbox" checked={accepted} onChange={(e) => onAccept(e.target.checked)} className="h-5 w-5 shrink-0 accent-rose-600" />
                        فاهم، وموافق على الخسارة دي
                    </label>
                </>
            )}
        </div>
    )
}
