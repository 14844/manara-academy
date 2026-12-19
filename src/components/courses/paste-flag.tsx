/** Warning shown to the grader when the server flagged an essay answer as pasted / injected. */
export function PasteFlag({ info }: { info?: { jumps?: number; max_jump?: number; max_rate?: number; keys?: number; length?: number; blocked_pastes?: number; typed_too_little?: boolean } | null }) {
    if (!info) return null
    const reasons: string[] = []
    if (info.jumps) reasons.push(`الإجابة زادت ${info.max_jump} حرف مرة واحدة (سرعة ${info.max_rate} حرف/ثانية، والكتابة العادية أقل من 8)`)
    if (info.typed_too_little) reasons.push(`طول الإجابة ${info.length} حرف لكن اللي اتكتب فعلاً على الكيبورد حوالي ${info.keys} بس`)
    if (info.blocked_pastes) reasons.push(`حاول يلصق ${info.blocked_pastes} مرة واتمنع`)
    return (
        <div className="rounded-xl border-2 border-red-300 bg-red-50 p-3 text-xs text-red-900 space-y-1" dir="rtl">
            <div className="font-black">⚠️ مشتبه إن الإجابة دي متلصقة ومش مكتوبة باليد</div>
            {reasons.map((r) => (
                <div key={r}>• {r}</div>
            ))}
        </div>
    )
}
