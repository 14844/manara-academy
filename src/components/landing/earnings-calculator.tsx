"use client"

import { useState } from "react"
import { PLAN_LIST, formatRate } from "@/lib/plans"
import { cn } from "@/lib/utils"

const egp = (n: number) => Math.round(n).toLocaleString("en-US")

/** Uses the same rates and monthly prices the platform charges (lib/plans). */
export function EarningsCalculator() {
    const [price, setPrice] = useState(200)
    const [sales, setSales] = useState(60)
    const total = price * sales
    const rows = PLAN_LIST.map((p) => ({ plan: p, net: total * (1 - p.commissionRate) - p.monthlyPrice }))
    const best = rows.reduce((a, b) => (b.net > a.net ? b : a))

    return (
        <div className="grid gap-8 rounded-3xl bg-[#0b2038] p-5 text-white sm:p-8 lg:grid-cols-2 lg:gap-14 lg:p-12">
            <div className="flex flex-col justify-center gap-8">
                <Slider label="سعر الكورس" value={price} unit="ج.م" min={50} max={1000} step={10} onChange={setPrice} />
                <Slider label="طلاب بيشتركوا في الشهر" value={sales} unit="طالب" min={5} max={500} step={5} onChange={setSales} />
            </div>
            <div>
                <p className="text-sm text-[#b9cbe0]">صافي ربحك في الشهر على باقة {best.plan.name}</p>
                <p className="mt-1 text-5xl font-bold tabular-nums text-[#ffd27a] sm:text-6xl" aria-live="polite">
                    {egp(best.net)} <span className="text-xl font-semibold">ج.م</span>
                </p>
                <ul className="mt-6 divide-y divide-white/10 border-t border-white/10">
                    {rows.map(({ plan, net }) => (
                        <li key={plan.id} className={cn("flex items-center justify-between gap-4 py-3", plan.id === best.plan.id ? "text-white" : "text-[#b9cbe0]")}>
                            <span>
                                <span className="font-semibold">{plan.name}</span>
                                <span className="block text-xs text-[#9fb4cc]">
                                    عمولة {formatRate(plan.commissionRate)}
                                    {plan.monthlyPrice > 0 ? ` + ${egp(plan.monthlyPrice)} ج.م في الشهر` : " ومن غير اشتراك"}
                                </span>
                            </span>
                            <span className="shrink-0 font-semibold tabular-nums">{egp(net)} ج.م</span>
                        </li>
                    ))}
                </ul>
            </div>
        </div>
    )
}

function Slider({ label, value, unit, onChange, ...range }: { label: string; value: number; unit: string; min: number; max: number; step: number; onChange: (n: number) => void }) {
    return (
        <label className="block">
            <span className="flex items-baseline justify-between gap-3">
                <span className="font-semibold">{label}</span>
                <span className="text-2xl font-bold tabular-nums">
                    {value.toLocaleString("en-US")} <span className="text-sm font-medium text-[#b9cbe0]">{unit}</span>
                </span>
            </span>
            <input
                type="range"
                value={value}
                onChange={(e) => onChange(Number(e.target.value))}
                className="mt-2 h-11 w-full cursor-pointer accent-[#ffd27a]"
                {...range}
            />
        </label>
    )
}
