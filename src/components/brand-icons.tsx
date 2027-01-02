import { Facebook, Instagram, Linkedin, Youtube, Users, MoreHorizontal, GraduationCap } from "lucide-react"

function TikTok({ className }: { className?: string }) {
    return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
            <path d="M12.53.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z" />
        </svg>
    )
}

/** Icon + soft brand tint for each "how did you hear about us" source. */
export const SOURCE_STYLE: Record<string, { Icon: React.ComponentType<{ className?: string }>; tint: string }> = {
    facebook: { Icon: Facebook, tint: "bg-[#1877F2]/10 text-[#1877F2]" },
    instagram: { Icon: Instagram, tint: "bg-[#E4405F]/10 text-[#E4405F]" },
    tiktok: { Icon: TikTok, tint: "bg-foreground/10 text-foreground" },
    linkedin: { Icon: Linkedin, tint: "bg-[#0A66C2]/10 text-[#0A66C2]" },
    youtube: { Icon: Youtube, tint: "bg-[#FF0000]/10 text-[#FF0000]" },
    colleague: { Icon: Users, tint: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
    my_teacher: { Icon: GraduationCap, tint: "bg-violet-500/10 text-violet-600 dark:text-violet-400" },
    friend: { Icon: Users, tint: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
    other: { Icon: MoreHorizontal, tint: "bg-muted text-muted-foreground" },
}

export function SourceIcon({ id, className = "h-4 w-4" }: { id?: string | null; className?: string }) {
    const s = SOURCE_STYLE[id || "other"] || SOURCE_STYLE.other
    return <s.Icon className={className} />
}
