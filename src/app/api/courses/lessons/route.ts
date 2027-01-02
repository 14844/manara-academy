import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase/admin";
import { getActiveServerAuth } from "@/lib/server-auth";
import { hasDepartment, resolveTeacher } from "@/lib/teacher-auth";
import { hasPermission } from "@/lib/permissions";
import { lessonsForViewer, loadContent, withContent } from "@/lib/course-content";

export const dynamic = "force-dynamic";

/**
 * GET ?courseId= → { modules }: what is inside the lessons, for people who are in the course:
 * a student with an active enrollment, its teacher (or his content team), the admin, a content reviewer.
 * Exam questions are never here, only how many there are.
 */
export async function GET(request: Request) {
    const user = await getActiveServerAuth(request);
    if (!user) return NextResponse.json({ error: "سجّل دخول الأول" }, { status: 401 });
    const courseId = new URL(request.url).searchParams.get("courseId") || "";
    if (!/^[\w-]{1,128}$/.test(courseId)) return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });

    const [course, content] = await Promise.all([adminDb.doc(`courses/${courseId}`).get(), loadContent(courseId)]);
    if (!course.exists) return NextResponse.json({ error: "الكورس غير موجود" }, { status: 404 });

    let allowed = hasPermission(user.role, "courses.review") || course.data()?.instructor_id === user.uid;
    if (!allowed && user.role === "teacher_assistant") {
        const team = await resolveTeacher(user);
        allowed = !!team && hasDepartment(team, "content") && course.data()?.instructor_id === team.uid;
    }
    if (!allowed) allowed = (await adminDb.doc(`enrollments/${user.uid}_${courseId}`).get()).data()?.status === "active";
    if (!allowed) return NextResponse.json({ error: "لازم تشترك في الكورس الأول" }, { status: 403 });

    return NextResponse.json({ modules: lessonsForViewer(withContent(course.data()!, content)) });
}
