"use client"

import { createContext, useContext, type ReactNode } from "react"
import type { TeacherMe, TeamDepartment } from "@/lib/team-departments"

const Ctx = createContext<TeacherMe | null>(null)

export function TeacherProvider({ me, children }: { me: TeacherMe; children: ReactNode }) {
    return <Ctx.Provider value={me}>{children}</Ctx.Provider>
}

/** Who is using the teacher area: the teacher (everything) or a team member (his departments only). The server checks again. */
export function useTeacher() {
    const me = useContext(Ctx)
    return {
        me,
        isOwner: !me || me.isOwner,
        can: (...d: TeamDepartment[]) => !me || me.isOwner || d.some((x) => me.departments.includes(x)),
    }
}

/** Rows of the teacher's data through the server (same code path for the teacher and his team). */
export async function teacherData<T = any>(set: string, params: Record<string, string> = {}): Promise<T[]> {
    const res = await fetch(`/api/instructor/data?${new URLSearchParams({ set, ...params })}`, { cache: "no-store" })
    const d = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(d.error || "فشل تحميل البيانات")
    return d.rows as T[]
}
