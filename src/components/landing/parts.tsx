import Link from "next/link"
import { ChevronDown, GraduationCap } from "lucide-react"
import { SupportInfo } from "@/components/support-info"

export function SectionHead({ title, children }: { title: string; children?: React.ReactNode }) {
    return (
        <div className="mb-8 max-w-2xl sm:mb-12">
            <h2 className="text-3xl font-bold leading-snug text-balance sm:text-4xl sm:leading-snug">{title}</h2>
            {children && <p className="mt-3 text-base leading-relaxed text-muted-foreground sm:text-lg">{children}</p>}
        </div>
    )
}

export function Steps({ items }: { items: { title: string; text: string }[] }) {
    return (
        <ol className="grid gap-8 md:grid-cols-3 md:gap-10">
            {items.map((s, i) => (
                <li key={s.title} className="flex gap-4 md:block">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-foreground text-lg font-bold text-background md:mb-4">{i + 1}</span>
                    <div>
                        <h3 className="text-xl font-bold">{s.title}</h3>
                        <p className="mt-1.5 leading-relaxed text-muted-foreground">{s.text}</p>
                    </div>
                </li>
            ))}
        </ol>
    )
}

export function Faq({ items }: { items: { q: string; a: React.ReactNode }[] }) {
    return (
        <div className="divide-y border-y">
            {items.map((f) => (
                <details key={f.q} className="group">
                    <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 text-lg font-semibold [&::-webkit-details-marker]:hidden">
                        {f.q}
                        <ChevronDown className="h-5 w-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
                    </summary>
                    <div className="max-w-2xl pb-5 leading-relaxed text-muted-foreground">{f.a}</div>
                </details>
            ))}
        </div>
    )
}

const COLUMNS: { title: string; links: [string, string][] }[] = [
    { title: "المنصة", links: [["/", "للمدرسين"], ["/students", "للطلاب"], ["/courses", "الكورسات"], ["/labs", "المختبرات"], ["/about", "عن المنصة"]] },
    { title: "حسابك", links: [["/login", "تسجيل الدخول"], ["/signup?role=instructor", "حساب مدرس"], ["/signup", "حساب طالب"], ["/help", "مركز المساعدة"], ["/faq", "الأسئلة الشائعة"]] },
    { title: "القواعد", links: [["/terms", "الشروط والأحكام"], ["/teacher-agreement", "اتفاقية المدرس"], ["/privacy", "سياسة الخصوصية"], ["/refund", "سياسة الاسترجاع"]] },
]

export function SiteFooter() {
    return (
        <footer className="border-t">
            <div className="container mx-auto grid grid-cols-2 gap-x-6 gap-y-10 py-12 lg:grid-cols-[1.6fr_1fr_1fr_1fr]">
                <div className="col-span-2 lg:col-span-1">
                    <p className="flex items-center gap-2 text-xl font-bold"><GraduationCap className="h-8 w-8 shrink-0" aria-hidden /> أكاديمية المنارة</p>
                    <p className="mt-3 max-w-xs text-sm leading-relaxed text-muted-foreground">منصة مصرية للكورسات والامتحانات والمعامل الافتراضية.</p>
                    <div className="mt-4 flex flex-col items-start text-sm">
                        <SupportInfo type="phone" linkType="tel" className="inline-flex min-h-11 items-center hover:underline" />
                        <SupportInfo type="email" linkType="mailto" className="inline-flex min-h-11 items-center break-all hover:underline" />
                    </div>
                </div>
                {COLUMNS.map((c) => (
                    <nav key={c.title} aria-label={c.title}>
                        <p className="font-bold">{c.title}</p>
                        <ul className="mt-2 text-sm text-muted-foreground">
                            {c.links.map(([href, name]) => (
                                <li key={href}><Link href={href} className="inline-flex min-h-11 items-center transition-colors hover:text-foreground">{name}</Link></li>
                            ))}
                        </ul>
                    </nav>
                ))}
            </div>
            <p className="container mx-auto border-t py-6 text-sm text-muted-foreground">© {new Date().getFullYear()} أكاديمية المنارة. جميع الحقوق محفوظة.</p>
        </footer>
    )
}
