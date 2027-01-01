"use client"

import { useState, useEffect } from "react"
import Link from "next/link"
import { useRouter, usePathname } from "next/navigation"
import {
    BarChart3,
    BookOpen,
    LayoutDashboard,
    Settings,
    Users,
    PlusCircle,
    GraduationCap,
    LogOut,
    Wallet,
    ClipboardList,
    Ticket,
    TrendingUp,
    Crown,
    Coins,
    MessagesSquare,
    Compass,
    UsersRound,
    PauseCircle
} from "lucide-react"
import { InstructorPlanProvider } from "@/components/plans/instructor-plan-context"
import { PlanIntroDialog } from "@/components/plans/plan-intro-dialog"
import { PlanChip } from "@/components/plans/plan-chip"
import { DashboardSkeleton } from "@/components/skeletons"
import { auth, db } from "@/lib/firebase/config"
import { onAuthStateChanged } from "firebase/auth"
import { doc, getDoc } from "firebase/firestore"
import { toast } from "sonner"
import { isBackofficeRole } from "@/lib/permissions"
import { Button } from "@/components/ui/button"
import { ThemeToggle } from "@/components/theme-toggle"
import { UserNav } from "../../components/user-nav"
import {
    Sheet,
    SheetContent,
    SheetHeader,
    SheetTitle,
    SheetTrigger,
} from "@/components/ui/sheet"
import { Menu } from "lucide-react"

const sidebarItems = [
    { name: "لوحة التحكم", href: "/instructor", icon: LayoutDashboard },
    { name: "كورساتي", href: "/instructor/courses", icon: BookOpen },
    { name: "الطلاب", href: "/instructor/students", icon: Users },
    { name: "طلبات الطلاب", href: "/instructor/requests", icon: MessagesSquare },
    { name: "تصحيح الإجابات", href: "/instructor/grading", icon: ClipboardList },
    { name: "تقارير أولياء الأمور", href: "/instructor/reports", icon: BarChart3 },
    { name: "الإحصائيات", href: "/instructor/analytics", icon: TrendingUp },
    { name: "إدارة الكوبونات", href: "/instructor/coupons", icon: Ticket },
    { name: "أرباحي", href: "/instructor/earnings", icon: Coins },
    { name: "المحفظة والسحب", href: "/instructor/withdrawals", icon: Wallet },
    { name: "تيمي", href: "/instructor/team", icon: UsersRound },
    { name: "باقتي", href: "/instructor/plan", icon: Crown },
    { name: "دليل المنصة", href: "/instructor/guide", icon: Compass },
    { name: "الإعدادات", href: "/instructor/settings", icon: Settings },
]

import { StatusGuard } from "@/components/auth/status-guard"
import { AgreementScreen } from "@/components/instructor/agreement"
import { AGREEMENT_VERSION } from "@/lib/teacher-agreement"
import { OnboardingGate } from "@/components/instructor/onboarding-gate"
import { TeacherProvider } from "@/components/instructor/teacher-context"
import { canOpenTeacherPage, type TeacherMe } from "@/lib/team-departments"

export default function InstructorLayout({
    children,
}: {
    children: React.ReactNode
}) {
    const router = useRouter()
    const pathname = usePathname()
    const [isLoading, setIsLoading] = useState(true)
    const [me, setMe] = useState<TeacherMe | null>(null)
    const [agreed, setAgreed] = useState(true)
    const [stopped, setStopped] = useState<string | null>(null)
    const [isSheetOpen, setIsSheetOpen] = useState(false)

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (user) => {
            if (!user) {
                router.push("/login")
                return
            }

            // Verify instructor role in Firestore
            const docRef = doc(db, "profiles", user.uid)
            const [docSnap, own] = await Promise.all([getDoc(docRef), getDoc(doc(db, "profiles_private", user.uid)).catch(() => null)])

            const profile = docSnap.exists() ? docSnap.data() : null
            if (profile?.role === 'instructor') {
                const name = profile.full_name || ""
                if (own?.exists()) setAgreed(own.data().agreement?.version === AGREEMENT_VERSION)
                setMe({ uid: user.uid, name, isOwner: true, instructorId: user.uid, instructorName: name, departments: [] })
            } else if (profile?.role === 'teacher_assistant') {
                // the server says which teacher and departments; a paused member gets a clear message instead of the area
                const res = await fetch("/api/instructor/me", { cache: "no-store" }).catch(() => null)
                const d = res ? await res.json().catch(() => ({})) : {}
                if (res?.ok) setMe(d)
                else if (res?.status === 403) setStopped(d.error || "حسابك متوقف حالياً. كلّم المدرس اللي أضافك.")
                else setStopped("مشكلة في الاتصال. افتح الصفحة تاني.")
            } else {
                toast.error("عذراً، لا تمتلك صلاحيات الوصول لهذه الصفحة")
                const role = docSnap.exists() ? docSnap.data().role : ''
                if (isBackofficeRole(role)) {
                    router.push("/admin")
                } else {
                    router.push("/dashboard")
                }
            }
            setIsLoading(false)
        })

        return () => unsubscribe()
    }, [router])

    if (isLoading) {
        return (
            <div className="flex min-h-screen bg-muted/30 font-arabic">
                <DashboardSkeleton />
            </div>
        )
    }

    if (stopped) {
        return (
            <StatusGuard>
                <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-muted/30 p-6 text-center font-arabic">
                    <PauseCircle className="h-12 w-12 text-muted-foreground" aria-hidden />
                    <p className="text-lg font-bold">{stopped}</p>
                    <Button variant="outline" asChild>
                        <Link href="/logout">تسجيل الخروج</Link>
                    </Button>
                </div>
            </StatusGuard>
        )
    }
    if (!me) return null
    if (me.isOwner && !agreed && pathname !== "/instructor/withdrawals") {
        return (
            <StatusGuard>
                <AgreementScreen onAccepted={() => setAgreed(true)} />
            </StatusGuard>
        )
    }

    const items = me.isOwner ? sidebarItems : sidebarItems.filter((i) => canOpenTeacherPage(i.href, me.departments))
    const allowed = me.isOwner || canOpenTeacherPage(pathname || "/instructor", me.departments)
    const canAddCourse = me.isOwner || me.departments.includes("content")

    return (
        <StatusGuard>
            <TeacherProvider me={me}>
            <InstructorPlanProvider>
            {me.isOwner && <OnboardingGate />}
            <div className="flex min-h-screen bg-muted/30">
                {/* Sidebar */}
                <aside className="hidden w-64 border-l bg-background md:block">
                    <div className="flex h-full flex-col gap-2">
                        <div className="flex h-16 items-center border-b px-6">
                            <Link href="/" className="flex items-center gap-2 font-bold text-xl">
                                <GraduationCap className="h-6 w-6 text-primary" />
                                <span>أكاديمية المنارة</span>
                            </Link>
                        </div>
                        <div className="flex-1 px-4 py-4">
                            <nav className="grid gap-1">
                                {items.map((item) => (
                                    <Link
                                        key={item.href}
                                        href={item.href}
                                        className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-all hover:bg-muted ${pathname === item.href ? "bg-muted text-primary" : "text-muted-foreground"
                                            }`}
                                    >
                                        <item.icon className="h-4 w-4" />
                                        {item.name}
                                    </Link>
                                ))}
                            </nav>
                            {me.isOwner && (
                                <div className="mt-4">
                                    <PlanChip />
                                </div>
                            )}
                        </div>
                        <div className="mt-auto border-t p-4">
                            <Button variant="ghost" className="w-full justify-start gap-3 text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors" asChild>
                                <Link href="/logout">
                                    <LogOut className="h-4 w-4" />
                                    تسجيل الخروج
                                </Link>
                            </Button>
                        </div>
                    </div>
                </aside>

                {/* Main Content */}
                <div className="flex-1 min-w-0 flex flex-col">
                    <header className="flex h-16 items-center justify-between border-b bg-background px-6">
                        <div className="flex items-center gap-4">
                            <Sheet open={isSheetOpen} onOpenChange={setIsSheetOpen}>
                                <SheetTrigger asChild>
                                    <Button variant="ghost" size="icon" className="md:hidden">
                                        <Menu className="h-5 w-5" />
                                    </Button>
                                </SheetTrigger>
                                <SheetContent side="right" className="w-64 p-0">
                                    <SheetHeader className="p-6 border-b text-right">
                                        <SheetTitle className="flex items-center gap-2 font-bold text-xl">
                                            <GraduationCap className="h-6 w-6 text-primary" />
                                            <span>أكاديمية المنارة</span>
                                        </SheetTitle>
                                    </SheetHeader>
                                    <div className="flex h-full flex-col gap-2">
                                        <div className="flex-1 px-4 py-4">
                                            <nav className="grid gap-1">
                                                {items.map((item) => (
                                                    <Link
                                                        key={item.href}
                                                        href={item.href}
                                                        onClick={() => setIsSheetOpen(false)}
                                                        className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-all hover:bg-muted ${pathname === item.href ? "bg-muted text-primary" : "text-muted-foreground"
                                                            }`}
                                                    >
                                                        <item.icon className="h-4 w-4" />
                                                        {item.name}
                                                    </Link>
                                                ))}
                                            </nav>
                                            {me.isOwner && (
                                                <div className="mt-4">
                                                    <PlanChip onNavigate={() => setIsSheetOpen(false)} />
                                                </div>
                                            )}
                                        </div>
                                        <div className="mt-auto border-t p-4">
                                            <Button variant="ghost" className="w-full justify-start gap-3 text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors" asChild onClick={() => setIsSheetOpen(false)}>
                                                <Link href="/logout">
                                                    <LogOut className="h-4 w-4" />
                                                    تسجيل الخروج
                                                </Link>
                                            </Button>
                                        </div>
                                    </div>
                                </SheetContent>
                            </Sheet>
                            <h1 className="text-lg font-semibold md:hidden">أكاديمية المنارة</h1>
                        </div>
                        <div className="flex items-center gap-4 mr-auto">
                            {canAddCourse && (
                                <Button size="sm" className="hidden sm:flex rounded-xl font-bold" asChild>
                                    <Link href="/instructor/courses/new">
                                        <PlusCircle className="ml-2 h-4 w-4" />
                                        كورس جديد
                                    </Link>
                                </Button>
                            )}
                            <ThemeToggle />
                            <UserNav />
                        </div>
                    </header>
                    <main className="flex-1 min-w-0 p-4 sm:p-6 md:p-8">
                        {allowed ? (
                            children
                        ) : (
                            <div className="flex flex-col items-center gap-4 py-24 text-center font-arabic">
                                <p className="font-bold">الصفحة دي مش من شغلك في التيم</p>
                                <Button variant="outline" asChild>
                                    <Link href="/instructor">الرئيسية</Link>
                                </Button>
                            </div>
                        )}
                    </main>
                </div>
            </div>
            {me.isOwner && <PlanIntroDialog />}
            </InstructorPlanProvider>
            </TeacherProvider>
        </StatusGuard>
    )
}
