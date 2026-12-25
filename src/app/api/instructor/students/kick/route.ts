import { NextResponse } from "next/server";
import { logRouteFailure } from "@/lib/server-auth";
import { getTeacherAuth } from "@/lib/teacher-auth";
import { logTeacher } from "@/lib/teacher-log";
import { adminDb } from "@/lib/firebase/admin";

/**
 * POST /api/instructor/students/kick  { studentId, reason, courseId? }
 * The reason is required and kept in the teacher's log.
 * Suspends (never deletes) the student's enrollment(s) in the caller's course(s).
 * - courseId given: only that course (must belong to the instructor; admins: any course).
 * - courseId omitted: every course of the instructor the student is enrolled in.
 * Counters (students_count / total_sales) are NOT decremented, so kicking can't unlock
 * price edits or course deletion. Admin refunds go through /api/admin/payments/refund.
 */
export async function POST(request: Request) {
    const user = await getTeacherAuth(request, "students", { admin: true });
    if (!user) {
        return NextResponse.json({ error: "غير مصرح لك بإجراء هذه العملية" }, { status: 403 });
    }

    try {
        const body = await request.json().catch(() => ({}));
        const { studentId, courseId } = body || {};
        const reason = String(body?.reason || "").trim().slice(0, 300);

        if (!studentId || typeof studentId !== "string" || !/^[\w-]+$/.test(studentId)) {
            return NextResponse.json({ error: "معرّف الطالب غير صالح" }, { status: 400 });
        }
        if (courseId !== undefined && courseId !== null && (typeof courseId !== "string" || !/^[\w-]+$/.test(courseId))) {
            return NextResponse.json({ error: "معرّف الكورس غير صالح" }, { status: 400 });
        }

        if (reason.length < 3) {
            return NextResponse.json({ error: "اكتب سبب الاستبعاد" }, { status: 400 });
        }

        let targetCourseIds: string[] = [];
        if (courseId) {
            const courseDoc = await adminDb.collection("courses").doc(courseId).get();
            if (!courseDoc.exists) {
                return NextResponse.json({ error: "الكورس غير موجود" }, { status: 404 });
            }
            if (user.role !== "admin" && courseDoc.data()?.instructor_id !== user.uid) {
                return NextResponse.json({ error: "ليس لديك صلاحية على هذا الكورس" }, { status: 403 });
            }
            targetCourseIds = [courseId];
        } else {
            if (user.role === "admin") {
                return NextResponse.json({ error: "معرّف الكورس مطلوب" }, { status: 400 });
            }
            const coursesSnap = await adminDb.collection("courses").where("instructor_id", "==", user.uid).get();
            targetCourseIds = coursesSnap.docs.map(d => d.id);
        }

        if (targetCourseIds.length === 0) {
            return NextResponse.json({ error: "لا توجد كورسات مسجلة لهذا المحاضر" }, { status: 400 });
        }

        const now = new Date().toISOString();
        const batch = adminDb.batch();
        const suspendedCourses: string[] = [];

        const refs = targetCourseIds.map(cid => adminDb.collection("enrollments").doc(`${studentId}_${cid}`));
        const snaps = refs.length ? await adminDb.getAll(...refs) : [];
        snaps.forEach((snap, i) => {
            if (!snap.exists) return;
            if (snap.data()?.status === "suspended") return;
            batch.update(snap.ref, {
                status: "suspended",
                suspended_at: now,
                suspended_by: user.actor.uid,
                updated_at: now,
            });
            suspendedCourses.push(targetCourseIds[i]);
        });

        if (suspendedCourses.length === 0) {
            return NextResponse.json({ error: "لم يتم العثور على اشتراكات نشطة لهذا الطالب في كورساتك" }, { status: 404 });
        }

        await batch.commit();

        const studentName = String(snaps.find((s) => s.exists)?.data()?.student_name || "طالب");
        await logTeacher(user, {
            dept: "students",
            action: "student_suspended",
            title: "استبعاد طالب من الكورسات",
            description: `${studentName} من ${suspendedCourses.length} كورس. السبب: ${reason}`,
            target_id: studentId,
            target_name: studentName,
        }, request);

        return NextResponse.json({ success: true, action: "suspended", count: suspendedCourses.length });
    } catch (err: any) {
        console.error("Kick student error:", err);
        await logRouteFailure(request, {
            action: "instructor_kick_student_failed",
            category: "course",
            title: "فشل استبعاد طالب من كورس",
            description: "تعذر استبعاد الطالب من الكورس",
            error: err,
            user: user.real,
        });
        return NextResponse.json({ error: "حدث خطأ أثناء استبعاد الطالب" }, { status: 500 });
    }
}
