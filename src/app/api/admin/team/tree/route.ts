import { NextResponse } from "next/server"
import { adminDb } from "@/lib/firebase/admin"
import { requirePermission } from "@/lib/server-auth"
import { getEffectivePlan } from "@/lib/plans"
import { STAFF_ROLES } from "@/lib/permissions"
import { teamCol, toMember, workingMembers, type TeamMember } from "@/lib/teacher-team"

/**
 * GET /api/admin/team/tree: who works where (the platform's team, and every teacher with his team).
 * Names, departments and status only. What a teacher's team does stays in the teacher's own log.
 */
export async function GET(request: Request) {
    const user = await requirePermission(request, "team.view")
    if (!user) return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    try {
        const [staffSnap, teacherSnap, teamSnap] = await Promise.all([
            adminDb.collection("profiles").where("role", "in", ["admin", ...STAFF_ROLES]).get(),
            adminDb.collection("profiles").where("role", "==", "instructor").get(),
            teamCol().get(),
        ])
        const team = teamSnap.docs
            .map((d) => toMember(d.id, d.data()))
            .filter((m) => m.status !== "removed")
            .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.uid.localeCompare(b.uid))
        const ids = [...new Set([...staffSnap.docs.map((d) => d.id), ...teacherSnap.docs.map((d) => d.id), ...team.map((m) => m.uid)])]
        const priv = new Map<string, any>()
        for (let i = 0; i < ids.length; i += 300) {
            const refs = ids.slice(i, i + 300).map((id) => adminDb.doc(`profiles_private/${id}`))
            for (const s of await adminDb.getAll(...refs)) priv.set(s.id, s.data() || {})
        }
        const blocked = (id: string) => ["blocked", "suspended", "rejected"].includes(String(priv.get(id)?.status))

        const byTeacher = new Map<string, TeamMember[]>()
        for (const m of team) byTeacher.set(m.instructor_id, [...(byTeacher.get(m.instructor_id) || []), m])

        const teachers = teacherSnap.docs
            .map((d) => {
                const plan = getEffectivePlan(priv.get(d.id)).plan
                const members = byTeacher.get(d.id) || []
                const working = new Set(workingMembers(members, plan.teamLimit).map((m) => m.uid))
                const active = ["active", "approved"].includes(String(priv.get(d.id)?.status || d.data().status))
                return {
                    id: d.id,
                    name: d.data().full_name || "بدون اسم",
                    status: blocked(d.id) ? "blocked" : active ? "active" : "pending",
                    plan: plan.name,
                    limit: plan.teamLimit,
                    members: members.map((m) => ({
                        id: m.uid,
                        name: m.name,
                        departments: m.departments,
                        status: blocked(m.uid) ? "blocked" : m.status === "paused" ? "paused" : working.has(m.uid) ? "active" : "over_plan",
                    })),
                }
            })
            .sort((a, b) => b.members.length - a.members.length || a.name.localeCompare(b.name, "ar"))

        return NextResponse.json({
            staff: staffSnap.docs.map((d) => ({ id: d.id, name: d.data().full_name || "بدون اسم", role: d.data().role, status: blocked(d.id) ? "blocked" : "active" })),
            teachers,
        })
    } catch (err) {
        console.error("Team tree error:", err)
        return NextResponse.json({ error: "حدث خطأ داخلي" }, { status: 500 })
    }
}
