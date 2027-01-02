"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { Ban, ChevronDown, GraduationCap, Landmark, Loader2, PlayCircle, Search, Users } from "lucide-react"
import { toast } from "sonner"
import { TablePageSkeleton } from "@/components/skeletons"
import { useAdminRole } from "@/components/admin/admin-role-context"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { getRoleLabel, STAFF_ROLES } from "@/lib/permissions"
import { departmentLabel } from "@/lib/team-departments"

type Status = "active" | "blocked" | "paused" | "over_plan" | "pending"
type Staff = { id: string; name: string; role: string; status: Status }
type Member = { id: string; name: string; departments: string[]; status: Status }
type Teacher = { id: string; name: string; status: Status; plan: string; limit: number; members: Member[] }

const STATUS: Record<Status, { label: string; tone: string }> = {
    active: { label: "شغال", tone: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" },
    blocked: { label: "موقوف من المنصة", tone: "bg-rose-500/10 text-rose-700 dark:text-rose-300" },
    paused: { label: "المدرس وقفه", tone: "bg-muted text-muted-foreground" },
    over_plan: { label: "واقف (الباقة)", tone: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
    pending: { label: "مستني موافقة", tone: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
}
const StatusChip = ({ status }: { status: Status }) => <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${STATUS[status].tone}`}>{STATUS[status].label}</span>

/** Children of a tree node: one line on the right with a short branch for each child. */
const Branches = ({ children }: { children: React.ReactNode }) => <ul className="mr-3 space-y-2 border-r-2 border-border pr-4 sm:mr-6 sm:pr-5">{children}</ul>
const Branch = ({ children }: { children: React.ReactNode }) => (
    <li className="relative before:absolute before:-right-4 before:top-5 before:h-0.5 before:w-4 before:bg-border sm:before:-right-5 sm:before:w-5">{children}</li>
)

export default function AdminTreePage() {
    const { can } = useAdminRole()
    const [data, setData] = useState<{ staff: Staff[]; teachers: Teacher[] } | null>(null)
    const [failed, setFailed] = useState(false)
    const [search, setSearch] = useState("")
    const [open, setOpen] = useState<Set<string>>(new Set())
    const [target, setTarget] = useState<{ id: string; name: string; block: boolean } | null>(null)
    const [busy, setBusy] = useState(false)

    const load = useCallback(async () => {
        try {
            const res = await fetch("/api/admin/team/tree", { cache: "no-store" })
            if (!res.ok) throw new Error()
            setData(await res.json())
            setFailed(false)
        } catch {
            setFailed(true)
        }
    }, [])
    useEffect(() => {
        load()
    }, [load])

    const teachers = useMemo(() => {
        const q = search.trim().toLowerCase()
        if (!data || !q) return data?.teachers || []
        return data.teachers.filter((t) => t.name.toLowerCase().includes(q) || t.members.some((m) => m.name.toLowerCase().includes(q)))
    }, [data, search])

    const toggle = (id: string) =>
        setOpen((prev) => {
            const next = new Set(prev)
            if (!next.delete(id)) next.add(id)
            return next
        })

    const setStatus = async () => {
        if (!target) return
        setBusy(true)
        try {
            const res = await fetch("/api/admin/users", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ userId: target.id, action: "update_status", status: target.block ? "suspended" : "active" }),
            })
            const d = await res.json().catch(() => ({}))
            if (!res.ok) throw new Error(d.error || "حصل خطأ، جرّب تاني")
            toast.success(target.block ? `حساب ${target.name} اتوقف` : `حساب ${target.name} رجع يشتغل`)
            setTarget(null)
            await load()
        } catch (e: any) {
            toast.error(e.message)
        } finally {
            setBusy(false)
        }
    }

    const blockButton = (id: string, name: string, status: Status) => {
        if (!can("users.manage_status") || status === "pending") return null
        return status === "blocked" ? (
            <Button variant="ghost" size="sm" className="h-9 shrink-0 gap-1.5 text-emerald-700 dark:text-emerald-300" onClick={() => setTarget({ id, name, block: false })}>
                <PlayCircle className="h-4 w-4" /> رجّعه
            </Button>
        ) : (
            <Button variant="ghost" size="sm" className="h-9 shrink-0 gap-1.5 text-rose-700 dark:text-rose-300" onClick={() => setTarget({ id, name, block: true })}>
                <Ban className="h-4 w-4" /> إيقاف
            </Button>
        )
    }

    if (failed)
        return (
            <div className="rounded-2xl bg-muted/40 p-10 text-center font-arabic">
                <p className="font-bold">الشجرة ما حمّلتش</p>
                <Button className="mt-4" onClick={load}>
                    جرّب تاني
                </Button>
            </div>
        )
    if (!data) return <TablePageSkeleton rowCount={8} />

    const roles = ["admin", ...STAFF_ROLES]
    const teamCount = data.teachers.reduce((n, t) => n + t.members.length, 0)

    return (
        <div className="space-y-8 pb-16 font-arabic">
            <div>
                <h1 className="text-2xl font-bold sm:text-3xl">شجرة الأدوار</h1>
                <p className="mt-1 max-w-2xl leading-relaxed text-muted-foreground">مين شغال فين. شغل تيم كل مدرس خاص بيه ومش ظاهر هنا، وتقدر توقف أي حساب لو فيه خطر.</p>
            </div>

            <section className="space-y-3">
                <div className="flex items-center gap-3 rounded-2xl bg-primary/10 p-4">
                    <Landmark className="h-6 w-6 shrink-0 text-primary" />
                    <h2 className="font-bold">تيم المنصة</h2>
                    <span className="mr-auto text-sm text-muted-foreground">{data.staff.length} عضو</span>
                </div>
                <Branches>
                    {roles.map((role) => {
                        const people = data.staff.filter((s) => s.role === role)
                        return (
                            <Branch key={role}>
                                <div className="rounded-xl border bg-card p-3 sm:p-4">
                                    <p className="font-bold">{getRoleLabel(role)}</p>
                                    {people.length === 0 ? (
                                        <p className="mt-1 text-sm text-muted-foreground">مفيش حد لسه</p>
                                    ) : (
                                        <div className="mt-2 flex flex-wrap gap-2">
                                            {people.map((p) => (
                                                <span key={p.id} className="inline-flex items-center gap-2 rounded-full bg-muted px-3 py-1 text-sm">
                                                    {p.name}
                                                    {p.status !== "active" && <StatusChip status={p.status} />}
                                                </span>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </Branch>
                        )
                    })}
                </Branches>
            </section>

            <section className="space-y-3">
                <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-indigo-500/10 p-4">
                    <GraduationCap className="h-6 w-6 shrink-0 text-indigo-600 dark:text-indigo-300" />
                    <h2 className="font-bold">المدرسين وتيماتهم</h2>
                    <span className="text-sm text-muted-foreground">
                        {data.teachers.length} مدرس، و{teamCount} عضو تيم
                    </span>
                    <div className="relative w-full sm:mr-auto sm:w-64">
                        <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                        <Input className="h-11 bg-background pr-10" placeholder="دوّر باسم مدرس أو عضو" aria-label="دوّر باسم مدرس أو عضو" value={search} onChange={(e) => setSearch(e.target.value)} />
                    </div>
                </div>
                {teachers.length === 0 && <p className="rounded-2xl bg-muted/40 p-10 text-center text-muted-foreground">مفيش حد بالاسم ده.</p>}
                <Branches>
                    {teachers.map((t) => {
                        const isOpen = open.has(t.id) || !!search.trim()
                        return (
                            <Branch key={t.id}>
                                <div className="space-y-3 rounded-xl border bg-card p-3 sm:p-4">
                                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                                        <span className="min-w-0 break-words font-bold">{t.name}</span>
                                        <StatusChip status={t.status} />
                                        <span className="text-xs text-muted-foreground">باقة {t.plan}</span>
                                        <div className="mr-auto flex items-center gap-1">
                                            {blockButton(t.id, t.name, t.status)}
                                            {t.members.length > 0 ? (
                                                <Button variant="ghost" size="sm" className="h-9 gap-1.5" aria-expanded={isOpen} onClick={() => toggle(t.id)}>
                                                    <Users className="h-4 w-4" /> {t.members.length} من {t.limit}
                                                    <ChevronDown className={`h-4 w-4 transition ${isOpen ? "rotate-180" : ""}`} />
                                                </Button>
                                            ) : (
                                                <span className="px-2 text-xs text-muted-foreground">من غير تيم</span>
                                            )}
                                        </div>
                                    </div>
                                    {isOpen && t.members.length > 0 && (
                                        <Branches>
                                            {t.members.map((m) => (
                                                <Branch key={m.id}>
                                                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg bg-muted/50 px-3 py-2">
                                                        <span className="min-w-0 break-words text-sm font-bold">{m.name}</span>
                                                        <span className="text-xs text-muted-foreground">{m.departments.map(departmentLabel).join("، ")}</span>
                                                        <StatusChip status={m.status} />
                                                        <span className="mr-auto">{blockButton(m.id, m.name, m.status)}</span>
                                                    </div>
                                                </Branch>
                                            ))}
                                        </Branches>
                                    )}
                                </div>
                            </Branch>
                        )
                    })}
                </Branches>
            </section>

            <Dialog open={!!target} onOpenChange={(o) => !o && setTarget(null)}>
                <DialogContent className="font-arabic" dir="rtl">
                    <DialogHeader>
                        <DialogTitle>{target?.block ? `إيقاف حساب ${target.name}؟` : `ترجيع حساب ${target?.name}؟`}</DialogTitle>
                        <DialogDescription>
                            {target?.block ? "هيخرج فوراً ومش هيقدر يدخل لحد ما ترجّعه. لو مدرس، تيمه كله هيقف معاه." : "هيقدر يدخل ويشتغل زي الأول."}
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter className="gap-2">
                        <Button variant={target?.block ? "destructive" : "default"} onClick={setStatus} disabled={busy}>
                            {busy && <Loader2 className="ml-2 h-4 w-4 animate-spin" />}
                            {target?.block ? "إيقاف الحساب" : "ترجيع الحساب"}
                        </Button>
                        <Button variant="outline" onClick={() => setTarget(null)}>
                            إلغاء
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    )
}
