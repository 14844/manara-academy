import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase/admin";
import { getServerAuth } from "@/lib/server-auth";
import { courseLessons, courseProgress } from "@/lib/course-progress";

/**
 * GET /api/instructor/reports/students?courseId=<courseId>
 * Secure server-side endpoint for instructors to fetch enrolled students and their report data
 * without hitting Firestore client security rules or missing index errors.
 */
export async function GET(request: Request) {
    try {
        const user = await getServerAuth(request);
        if (!user || (user.role !== "instructor" && user.role !== "admin")) {
            return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
        }

        const { searchParams } = new URL(request.url);
        const courseId = searchParams.get("courseId");

        if (!courseId) {
            return NextResponse.json({ error: "معرّف الكورس مطلوب" }, { status: 400 });
        }

        // 1. Verify course ownership
        const courseRef = adminDb.collection("courses").doc(courseId);
        const courseSnap = await courseRef.get();
        if (!courseSnap.exists) {
            return NextResponse.json({ error: "الكورس غير موجود" }, { status: 404 });
        }
        const courseData = courseSnap.data() || {};
        if (user.role !== "admin" && courseData.instructor_id !== user.uid) {
            return NextResponse.json({ error: "غير مصرح لك بإدارة هذا الكورس" }, { status: 403 });
        }

        const totalLessons = courseLessons(courseData).length;

        // 2. Fetch all enrollments for this course
        const enrollmentsSnap = await adminDb
            .collection("enrollments")
            .where("course_id", "==", courseId)
            .get();

        const enrollments = enrollmentsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

        if (enrollments.length === 0) {
            return NextResponse.json({
                course: {
                    id: courseId,
                    title: courseData.title || "كورس",
                    totalLessons,
                },
                students: [],
            });
        }

        // 3. Batch fetch profiles and submissions for all students
        const studentIds = Array.from(new Set(enrollments.map((e: any) => e.student_id).filter(Boolean)));

        // Fetch profiles & profiles_private in parallel chunks of 30
        const profilesMap: Record<string, any> = {};
        for (let i = 0; i < studentIds.length; i += 30) {
            const chunk = studentIds.slice(i, i + 30);
            const [pubDocs, privDocs] = await Promise.all([
                Promise.all(chunk.map((id) => adminDb.collection("profiles").doc(id).get())),
                Promise.all(chunk.map((id) => adminDb.collection("profiles_private").doc(id).get())),
            ]);

            chunk.forEach((id, idx) => {
                const pub = pubDocs[idx].exists ? pubDocs[idx].data() || {} : {};
                const priv = privDocs[idx].exists ? privDocs[idx].data() || {} : {};
                profilesMap[id] = {
                    ...pub,
                    ...priv,
                    id,
                };
            });
        }

        // Fetch submissions for this course
        const submissionsSnap = await adminDb
            .collection("submissions")
            .where("course_id", "==", courseId)
            .get();

        const submissionsByStudent: Record<string, any[]> = {};
        submissionsSnap.docs.forEach((doc) => {
            const data = doc.data();
            const sid = data.student_id;
            if (sid) {
                if (!submissionsByStudent[sid]) submissionsByStudent[sid] = [];
                submissionsByStudent[sid].push({ id: doc.id, ...data });
            }
        });

        // Assemble student list
        const students = enrollments.map((enr: any) => {
            const profile = profilesMap[enr.student_id] || {};
            const subs = submissionsByStudent[enr.student_id] || [];
            const { done, percent } = courseProgress(courseData, enr.completed_lessons);

            return {
                id: enr.student_id,
                name: profile.full_name || enr.student_name || "طالب بدون اسم",
                email: profile.email || "غير متوفر",
                phone: profile.phone || "غير متوفر",
                parentPhone: profile.parent_phone || "",
                studentCode: profile.student_id || enr.student_unique_id || "N/A",
                avatar: profile.avatar_url || null,
                progress: percent,
                completedLessons: done,
                totalLessons,
                lastAccessed: enr.last_accessed || (enr.completed_lessons?.length ? enr.updated_at : null) || null,
                submissions: subs,
                enrollmentId: enr.id,
                status: enr.status || "active",
            };
        });

        return NextResponse.json({
            course: {
                id: courseId,
                title: courseData.title || "كورس",
                totalLessons,
            },
            students,
        });
    } catch (err: any) {
        console.error("Reports students API error:", err);
        return NextResponse.json({ error: "حدث خطأ أثناء تحميل بيانات الطلاب" }, { status: 500 });
    }
}
