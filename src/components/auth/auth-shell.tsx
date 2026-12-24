import Link from "next/link"
import { GraduationCap } from "lucide-react"
import { LighthouseArt } from "@/components/landing/lighthouse-art"
import { ThemeToggle } from "@/components/theme-toggle"
import { cn } from "@/lib/utils"

/** Shared frame of the login and signup pages: form on one side, the lighthouse on the other (large screens). */
export function AuthShell({ title, subtitle, wide, children }: { title: string; subtitle: string; wide?: boolean; children: React.ReactNode }) {
    return (
        <div className="flex min-h-dvh flex-col bg-background p-3 sm:p-6">
            <header className={cn("mx-auto flex w-full items-center justify-between px-1 pb-3 sm:pb-5", wide ? "max-w-6xl" : "max-w-5xl")}>
                <Link href="/" className="flex min-h-11 items-center gap-2 text-lg font-bold">
                    <GraduationCap className="h-7 w-7 shrink-0" aria-hidden /> أكاديمية المنارة
                </Link>
                <ThemeToggle />
            </header>
            <main className={cn("mx-auto my-auto grid w-full overflow-clip rounded-3xl border bg-card", wide ? "max-w-6xl lg:grid-cols-[1fr_1.5fr]" : "max-w-5xl lg:grid-cols-2")}>
                <aside className="hidden bg-[#0f2f55] text-white lg:block">
                    {/* Stays in view while the long signup form scrolls */}
                    <div className="sticky top-0 h-full max-h-dvh min-h-[36rem] overflow-hidden bg-[linear-gradient(#081626,#0d2747_60%,#0f2f55)] p-10">
                        <p className="relative z-10 text-3xl font-bold leading-snug">المدرس يشرح، والطالب يفهم، وولي الأمر يطمّن.</p>
                        <LighthouseArt className="absolute inset-x-0 bottom-0 h-[78%] max-h-[40rem] w-full" />
                    </div>
                </aside>
                <div className="flex flex-col justify-center px-4 py-8 sm:px-10 sm:py-12">
                    <div className={cn("mx-auto w-full", wide ? "max-w-xl" : "max-w-sm")}>
                        <h1 className="text-2xl font-bold sm:text-3xl">{title}</h1>
                        <p className="mb-7 mt-1.5 text-muted-foreground">{subtitle}</p>
                        {children}
                    </div>
                </div>
            </main>
        </div>
    )
}
