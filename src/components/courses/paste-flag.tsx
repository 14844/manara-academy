/** Warning shown to the grader when the server flagged an essay answer as pasted / injected. */
export function PasteFlag({ info }: { info?: { jumps?: number; max_jump?: number; max_rate?: number; keys?: number; length?: number; blocked_pastes?: number; script?: number; typed_too_little?: boolean } | null }) {
    if (!info) return null
    const reasons: string[] = []
    if (info.jumps) reasons.push(`الإجابة زادت ${info.max_jump} حرف مرة واحدة (سرعة ${info.max_rate} حرف/ثانية، والكتابة العادية أقل من 8)`)
    if (info.typed_too_little) reasons.push(`طول الإجابة ${info.length} حرف لكن اللي اتكتب فعلاً على الكيبورد حوالي ${info.keys} بس`)
    if (info.script) reasons.push(`حاول يكتب الإجابة بكود ${info.script} مرة واتمنع`)
    if (info.blocked_pastes) reasons.push(`حاول يلصق ${info.blocked_pastes} مرة واتمنع`)
    // refused attempts alone say nothing bad about the answer that was finally written
    const answerOk = !info.jumps && !info.typed_too_little
    return (
        <div className={`rounded-xl p-3 text-xs space-y-1 ${answerOk ? "bg-amber-500/10 text-amber-800 dark:text-amber-300" : "bg-rose-500/10 text-rose-800 dark:text-rose-300"}`} dir="rtl">
            <div className="font-bold">{answerOk ? "حاول يغش ومعرفش، والإجابة اللي قدامك شكلها مكتوبة بإيده" : "الإجابة دي غالباً مش مكتوبة بإيده، راجعها قبل ما تحط الدرجة"}</div>
            {reasons.map((r) => (
                <div key={r}>• {r}</div>
            ))}
        </div>
    )
}
