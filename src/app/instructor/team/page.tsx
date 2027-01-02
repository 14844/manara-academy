"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { Check, Crown, Eye, EyeOff, History, KeyRound, Loader2, MoreVertical, Pause, Pencil, Play, Trash2, UserPlus, UsersRound } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { TablePageSkeleton } from "@/components/skeletons"
import { TEAM_DEPARTMENTS, departmentLabel, type TeamDepartment } from "@/lib/team-departments"

interface Member {
    uid: string
    name: string
    email: string
    departments: TeamDepartment[]
    last_login: string | null
    week: number
    state: "active" | "paused" | "over_limit" | "blocked"
}
interface Team {
    planName: string
    limit: number
    active: number
    members: Member[]
}
interface LogItem {
    id: string
    dept: string
    title: string
    description: string
    actor_id: string
    actor_name: string
    actor_type: string
    at: number
}

const STATE = {
    active: { label: "شغال", cls: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" },
    paused: { label: "موقوف", cls: "bg-muted text-muted-foreground" },
    over_limit: { label: "متوقف: زيادة عن باقتك", cls: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
    blocked: { label: "موقوف من المنصة", cls: "bg-rose-500/10 text-rose-700 dark:text-rose-300" },
}
const when = (v: string | number | null) => (v ? new Date(v).toLocaleString("ar-EG", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "لسه مادخلش")

type DialogKind = null | { kind: "create" } | { kind: "edit" | "password" | "remove"; member: Member }

export default function TeamPage() {
    const [team, setTeam] = useState<Team | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [tab, setTab] = useState<"members" | "log">("members")
    const [logMember, setLogMember] = useState("")
    const [dialog, setDialog] = useState<DialogKind>(null)
    const [busy, setBusy] = useState(false)

    const load = useCallback(async () => {
        const res = await fetch("/api/instructor/team", { cache: "no-store" }).catch(() => null)
        const d = await res?.json().catch(() => ({}))
        if (res?.ok) setTeam(d)
        else setError(d?.error || "فشل تحميل التيم")
    }, [])
    useEffect(() => {
        load()
    }, [load])

    const act = async (body: Record<string, unknown>, done: string) => {
        setBusy(true)
        try {
            const res = await fetch("/api/instructor/team", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
            const d = await res.json().catch(() => ({}))
            if (!res.ok) throw new Error(d.error || "حصل خطأ")
            toast.success(done)
            setDialog(null)
            await load()
        } catch (e: any) {
            toast.error(e.message)
        } finally {
            setBusy(false)
        }
    }

    if (error) return <p className="py-24 text-center font-arabic font-bold">{error}</p>
    if (!team) return <TablePageSkeleton rowCount={5} />

    const full = team.active >= team.limit
    const locked = team.limit === 0

    return (
        <div className="space-y-6 font-arabic" dir="rtl">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold sm:text-3xl">تيمي</h1>
                    <p className="text-muted-foreground">{locked ? "ناس تساعدك في الشغل، وكل واحد بيشوف قسمه بس" : `${team.active} من ${team.limit} أعضاء شغالين — باقة ${team.planName}`}</p>
                </div>
                {!locked && (
                    <Button className="h-11 gap-2" onClick={() => setDialog({ kind: "create" })} disabled={full}>
                        <UserPlus className="h-4 w-4" /> ضيف عضو
                    </Button>
                )}
            </div>

            {locked && (
                <div className="flex flex-col items-start gap-4 rounded-2xl bg-primary/5 p-6 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1">
                        <p className="font-bold">التيم متاح من باقة المحترف</p>
                        <p className="text-sm text-muted-foreground">المحترف لحد 5 أعضاء، والنخبة لحد 14 عضو.</p>
                    </div>
                    <Button asChild className="gap-2">
                        <Link href="/instructor/plan">
                            <Crown className="h-4 w-4" /> شوف الباقات
                        </Link>
                    </Button>
                </div>
            )}
            {!locked && full && <p className="rounded-xl bg-amber-500/10 px-4 py-3 text-sm font-bold text-amber-700 dark:text-amber-300">باقتك وصلت للحد. وقّف عضو أو رقّي باقتك علشان تضيف حد جديد.</p>}
            {team.members.some((m) => m.state === "over_limit") && (
                <p className="rounded-xl bg-amber-500/10 px-4 py-3 text-sm font-bold text-amber-700 dark:text-amber-300">عندك أعضاء أكتر من باقتك، والزيادة متوقفة. وقّف اللي مش محتاجه، واللي بعده هيشتغل مكانه.</p>
            )}

            <div className="flex gap-2">
                {(
                    [
                        ["members", "الأعضاء", UsersRound],
                        ["log", "سجل الشغل", History],
                    ] as const
                ).map(([k, label, Icon]) => (
                    <button
                        key={k}
                        onClick={() => {
                            setTab(k)
                            setLogMember("")
                        }}
                        className={`flex h-10 items-center gap-2 rounded-full px-4 text-sm font-bold transition ${tab === k ? "bg-primary text-primary-foreground" : "bg-muted/60 hover:bg-muted"}`}
                    >
                        <Icon className="h-4 w-4" /> {label}
                    </button>
                ))}
            </div>

            {tab === "log" ? (
                <TeamLog members={team.members} member={logMember} setMember={setLogMember} />
            ) : team.members.length === 0 ? (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {TEAM_DEPARTMENTS.map((d) => (
                        <div key={d.id} className="rounded-2xl border bg-card p-5">
                            <p className="font-bold">{d.label}</p>
                            <p className="mt-1 text-sm text-muted-foreground">{d.desc}</p>
                        </div>
                    ))}
                </div>
            ) : (
                <div className="grid gap-3">
                    {team.members.map((m) => (
                        <div key={m.uid} className={`flex flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl border bg-card p-4 sm:p-5 ${m.state === "active" ? "" : "opacity-80"}`}>
                            <div className="flex min-w-0 flex-1 basis-60 items-center gap-3">
                                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary/10 font-bold text-primary">{m.name.charAt(0)}</span>
                                <div className="min-w-0">
                                    <p className="truncate font-bold">{m.name}</p>
                                    <p className="truncate text-xs text-muted-foreground" dir="ltr">
                                        {m.email}
                                    </p>
                                </div>
                            </div>
                            <div className="flex flex-1 basis-52 flex-wrap gap-1.5">
                                {m.departments.map((d) => (
                                    <span key={d} className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary">
                                        {departmentLabel(d)}
                                    </span>
                                ))}
                            </div>
                            <div className="basis-40 space-y-1 text-xs text-muted-foreground">
                                <span className={`inline-block rounded-full px-2.5 py-1 font-bold ${STATE[m.state].cls}`}>{STATE[m.state].label}</span>
                                <p>آخر دخول: {when(m.last_login)}</p>
                            </div>
                            <button
                                className="text-sm font-bold text-primary hover:underline"
                                onClick={() => {
                                    setLogMember(m.uid)
                                    setTab("log")
                                }}
                            >
                                {m.week.toLocaleString("ar-EG")} إجراء في 7 أيام
                            </button>
                            <DropdownMenu dir="rtl">
                                <DropdownMenuTrigger asChild>
                                    <Button variant="ghost" size="icon" className="h-10 w-10 rounded-full" aria-label={`خيارات ${m.name}`}>
                                        <MoreVertical className="h-4 w-4" />
                                    </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-48 p-2">
                                    <DropdownMenuItem className="gap-2 p-2.5" onClick={() => setDialog({ kind: "edit", member: m })}>
                                        <Pencil className="h-4 w-4" /> الاسم والأقسام
                                    </DropdownMenuItem>
                                    <DropdownMenuItem className="gap-2 p-2.5" onClick={() => setDialog({ kind: "password", member: m })}>
                                        <KeyRound className="h-4 w-4" /> باسورد جديد
                                    </DropdownMenuItem>
                                    {m.state === "paused" ? (
                                        <DropdownMenuItem className="gap-2 p-2.5" disabled={busy} onClick={() => act({ action: "resume", uid: m.uid }, "رجع للشغل")}>
                                            <Play className="h-4 w-4" /> رجّعه للشغل
                                        </DropdownMenuItem>
                                    ) : (
                                        <DropdownMenuItem className="gap-2 p-2.5" disabled={busy} onClick={() => act({ action: "pause", uid: m.uid }, "اتوقف وخرج من حسابه")}>
                                            <Pause className="h-4 w-4" /> وقّفه
                                        </DropdownMenuItem>
                                    )}
                                    <DropdownMenuItem className="gap-2 p-2.5 text-destructive focus:text-destructive" onClick={() => setDialog({ kind: "remove", member: m })}>
                                        <Trash2 className="h-4 w-4" /> احذف الحساب
                                    </DropdownMenuItem>
                                </DropdownMenuContent>
                            </DropdownMenu>
                        </div>
                    ))}
                </div>
            )}

            {(dialog?.kind === "create" || dialog?.kind === "edit") && (
                <MemberDialog key={dialog.kind === "edit" ? dialog.member.uid : "new"} member={dialog.kind === "edit" ? dialog.member : null} busy={busy} onClose={() => setDialog(null)} act={act} />
            )}
            {dialog?.kind === "password" && <PasswordDialog member={dialog.member} busy={busy} onClose={() => setDialog(null)} act={act} />}
            {dialog?.kind === "remove" && (
                <Dialog open onOpenChange={(o) => !o && setDialog(null)}>
                    <DialogContent className="font-arabic sm:max-w-md" dir="rtl">
                        <DialogHeader>
                            <DialogTitle>تحذف حساب {dialog.member.name}؟</DialogTitle>
                            <DialogDescription>الحساب هيتمسح ومش هيرجع، بس شغله هيفضل في السجل. لو ممكن تحتاجه تاني وقّفه أحسن.</DialogDescription>
                        </DialogHeader>
                        <DialogFooter className="gap-2">
                            <Button variant="destructive" disabled={busy} onClick={() => act({ action: "remove", uid: dialog.member.uid }, "الحساب اتحذف")}>
                                احذف نهائي
                            </Button>
                            <Button variant="outline" onClick={() => setDialog(null)}>
                                رجوع
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            )}
        </div>
    )
}

type Act = (body: Record<string, unknown>, done: string) => Promise<void>

function PasswordInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
    const [show, setShow] = useState(false)
    return (
        <div className="space-y-1.5">
            <Label htmlFor="member-pass">الباسورد</Label>
            <div className="relative">
                <Input id="member-pass" dir="ltr" type={show ? "text" : "password"} autoComplete="new-password" value={value} maxLength={100} onChange={(e) => onChange(e.target.value)} className="h-11 pl-11" />
                <button type="button" onClick={() => setShow(!show)} aria-label={show ? "اخفي الباسورد" : "اظهر الباسورد"} className="absolute left-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center text-muted-foreground">
                    {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
            </div>
            <p className="text-xs text-muted-foreground">8 حروف أو أكتر. ابعته للعضو بنفسك، مش هيظهر تاني.</p>
        </div>
    )
}

function MemberDialog({ member, busy, onClose, act }: { member: Member | null; busy: boolean; onClose: () => void; act: Act }) {
    const [name, setName] = useState(member?.name || "")
    const [email, setEmail] = useState("")
    const [pass, setPass] = useState("")
    const [deps, setDeps] = useState<TeamDepartment[]>(member?.departments || [])
    const ready = name.trim().length >= 3 && deps.length > 0 && (!!member || (email.includes("@") && pass.length >= 8))
    return (
        <Dialog open onOpenChange={(o) => !o && onClose()}>
            <DialogContent className="max-h-[90dvh] overflow-y-auto font-arabic sm:max-w-lg" dir="rtl">
                <DialogHeader>
                    <DialogTitle>{member ? `تعديل ${member.name}` : "ضيف عضو"}</DialogTitle>
                    <DialogDescription>{member ? "التعديل بيشتغل فوراً." : "إنت اللي بتعمل الحساب، والعضو يدخل بيه من صفحة تسجيل الدخول العادية."}</DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                    <div className="space-y-1.5">
                        <Label htmlFor="member-name">الاسم</Label>
                        <Input id="member-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} className="h-11" />
                    </div>
                    {!member && (
                        <>
                            <div className="space-y-1.5">
                                <Label htmlFor="member-email">الإيميل</Label>
                                <Input id="member-email" dir="ltr" type="email" autoComplete="off" value={email} maxLength={200} onChange={(e) => setEmail(e.target.value)} className="h-11" />
                            </div>
                            <PasswordInput value={pass} onChange={setPass} />
                        </>
                    )}
                    <div className="space-y-2">
                        <Label>هيشتغل في إيه؟</Label>
                        {TEAM_DEPARTMENTS.map((d) => {
                            const on = deps.includes(d.id)
                            return (
                                <button key={d.id} type="button" role="checkbox" aria-checked={on} onClick={() => setDeps(on ? deps.filter((x) => x !== d.id) : [...deps, d.id])} className={`flex w-full items-center gap-3 rounded-xl px-4 py-3 text-right transition ${on ? "bg-primary/10" : "bg-muted/50 hover:bg-muted"}`}>
                                    <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded ${on ? "bg-primary text-primary-foreground" : "bg-background ring-1 ring-border"}`}>{on && <Check className="h-3.5 w-3.5" />}</span>
                                    <span>
                                        <span className="block text-sm font-bold">{d.label}</span>
                                        <span className="block text-xs text-muted-foreground">{d.desc}</span>
                                    </span>
                                </button>
                            )
                        })}
                    </div>
                </div>
                <DialogFooter className="gap-2">
                    <Button disabled={!ready || busy} onClick={() => (member ? act({ action: "update", uid: member.uid, name, departments: deps }, "اتحفظ") : act({ action: "create", name, email, password: pass, departments: deps }, "العضو اتضاف ويقدر يدخل دلوقتي"))}>
                        {busy && <Loader2 className="ml-2 h-4 w-4 animate-spin" />}
                        {member ? "حفظ" : "ضيف العضو"}
                    </Button>
                    <Button variant="outline" onClick={onClose}>
                        إلغاء
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}

function PasswordDialog({ member, busy, onClose, act }: { member: Member; busy: boolean; onClose: () => void; act: Act }) {
    const [pass, setPass] = useState("")
    return (
        <Dialog open onOpenChange={(o) => !o && onClose()}>
            <DialogContent className="font-arabic sm:max-w-md" dir="rtl">
                <DialogHeader>
                    <DialogTitle>باسورد جديد لـ {member.name}</DialogTitle>
                    <DialogDescription>هيخرج من حسابه على كل الأجهزة، ويدخل بالباسورد الجديد.</DialogDescription>
                </DialogHeader>
                <PasswordInput value={pass} onChange={setPass} />
                <DialogFooter className="gap-2">
                    <Button disabled={pass.length < 8 || busy} onClick={() => act({ action: "password", uid: member.uid, password: pass }, "الباسورد اتغير")}>
                        {busy && <Loader2 className="ml-2 h-4 w-4 animate-spin" />}
                        غيّر الباسورد
                    </Button>
                    <Button variant="outline" onClick={onClose}>
                        إلغاء
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}

function TeamLog({ members, member, setMember }: { members: Member[]; member: string; setMember: (v: string) => void }) {
    const [dept, setDept] = useState("")
    const [items, setItems] = useState<LogItem[] | null>(null)
    const [next, setNext] = useState<number | null>(null)
    const [more, setMore] = useState(false)

    const fetchPage = useCallback(
        async (before: number | null) => {
            const p = new URLSearchParams({ member, dept, ...(before ? { before: String(before) } : {}) })
            const res = await fetch(`/api/instructor/team/log?${p}`, { cache: "no-store" }).catch(() => null)
            const d = await res?.json().catch(() => ({}))
            if (!res?.ok) {
                toast.error(d?.error || "فشل تحميل السجل")
                return { items: [], next: null }
            }
            return d as { items: LogItem[]; next: number | null }
        },
        [member, dept],
    )
    useEffect(() => {
        let alive = true
        setItems(null)
        fetchPage(null).then((d) => {
            if (!alive) return
            setItems(d.items)
            setNext(d.next)
        })
        return () => {
            alive = false
        }
    }, [fetchPage])

    const select = "h-10 rounded-xl border bg-background px-3 text-sm font-bold"
    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
                <select aria-label="العضو" value={member} onChange={(e) => setMember(e.target.value)} className={select}>
                    <option value="">كل التيم</option>
                    {members.map((m) => (
                        <option key={m.uid} value={m.uid}>
                            {m.name}
                        </option>
                    ))}
                </select>
                <select aria-label="القسم" value={dept} onChange={(e) => setDept(e.target.value)} className={select}>
                    <option value="">كل الأقسام</option>
                    {TEAM_DEPARTMENTS.map((d) => (
                        <option key={d.id} value={d.id}>
                            {d.label}
                        </option>
                    ))}
                    <option value="team">إدارة التيم</option>
                </select>
                <p className="text-xs text-muted-foreground">السجل ده ليك إنت بس، ومحدش يقدر يعدله أو يمسحه.</p>
            </div>
            {items === null ? (
                <div className="flex justify-center py-16">
                    <Loader2 className="h-6 w-6 animate-spin text-primary" />
                </div>
            ) : items.length === 0 ? (
                <p className="rounded-2xl bg-muted/40 py-14 text-center text-sm text-muted-foreground">مفيش شغل متسجل لسه</p>
            ) : (
                <ol className="divide-y rounded-2xl border bg-card">
                    {items.map((e) => (
                        <li key={e.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1 px-4 py-3 sm:px-5">
                            <div className="min-w-0 flex-1 basis-64">
                                <p className="text-sm font-bold">
                                    {e.title} <span className="font-normal text-muted-foreground">• {e.actor_type === "teacher" ? "إنت" : e.actor_name}</span>
                                </p>
                                <p className="break-words text-sm text-muted-foreground">{e.description}</p>
                            </div>
                            <time className="shrink-0 text-xs text-muted-foreground">{when(e.at)}</time>
                        </li>
                    ))}
                </ol>
            )}
            {next && items && items.length > 0 && (
                <Button
                    variant="outline"
                    disabled={more}
                    onClick={async () => {
                        setMore(true)
                        const d = await fetchPage(next)
                        setItems([...items, ...d.items])
                        setNext(d.next)
                        setMore(false)
                    }}
                >
                    {more && <Loader2 className="ml-2 h-4 w-4 animate-spin" />}
                    عرض أقدم
                </Button>
            )}
        </div>
    )
}
