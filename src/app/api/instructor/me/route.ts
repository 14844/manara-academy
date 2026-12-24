import { NextResponse } from "next/server";
import { getTeacherAuth } from "@/lib/teacher-auth";
import type { TeacherMe } from "@/lib/team-departments";

/** GET /api/instructor/me — who is working in the teacher area and which departments they have. */
export async function GET(request: Request) {
    const user = await getTeacherAuth(request, "any");
    if (!user) return NextResponse.json({ error: "حسابك متوقف حالياً. كلّم المدرس اللي أضافك." }, { status: 403 });
    const me: TeacherMe = {
        uid: user.actor.uid,
        name: user.actor.name,
        isOwner: user.actor.isOwner,
        instructorId: user.uid,
        instructorName: user.profile?.full_name || "",
        departments: user.departments || [],
    };
    return NextResponse.json(me);
}
