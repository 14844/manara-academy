import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase/admin";
import { getServerAuth, logRouteFailure } from "@/lib/server-auth";
import { checkRateLimitAsync, getClientIp } from "@/lib/rate-limiter";
import { courseLessons, courseProgress } from "@/lib/course-progress";

export async function POST(request: Request) {
    try {
        const user = await getServerAuth(request);
        if (!user) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const clientIp = getClientIp(request);
        const rateCheck = await checkRateLimitAsync(`progress_${user.uid || clientIp}`, 60, 60);
        if (!rateCheck.success) {
            return NextResponse.json({ error: "Too many progress updates" }, { status: 429 });
        }

        const body = await request.json();
        const { courseId } = body;
        // lesson ids are numbers on most courses (Date.now() at creation), strings on some: store them as strings
        const rawLesson = body?.lessonId;
        const lessonId = typeof rawLesson === "number" && Number.isFinite(rawLesson) ? String(rawLesson) : typeof rawLesson === "string" ? rawLesson : "";

        if (!courseId || typeof courseId !== "string" || !/^[\w-]{1,80}$/.test(courseId) || !/^[\w-]{1,80}$/.test(lessonId)) {
            return NextResponse.json({ error: "Invalid parameters" }, { status: 400 });
        }

        // Fetch course document to verify the lesson
        const courseRef = adminDb.collection("courses").doc(courseId);
        const courseSnap = await courseRef.get();
        if (!courseSnap.exists) {
            return NextResponse.json({ error: "Course not found" }, { status: 404 });
        }

        const courseData = courseSnap.data() || {};

        const lessonExists = courseLessons(courseData).some((l: any) => l.id?.toString() === lessonId.toString());
        if (!lessonExists) {
            return NextResponse.json({ error: "Lesson does not belong to course" }, { status: 400 });
        }

        const enrollmentId = `${user.uid}_${courseId}`;
        const enrollmentRef = adminDb.collection("enrollments").doc(enrollmentId);

        let newProgress = 0;
        let newCompleted: string[] = [];

        await adminDb.runTransaction(async (t) => {
            const enrollmentSnap = await t.get(enrollmentRef);
            if (!enrollmentSnap.exists) {
                throw new Error("ENROLLMENT_NOT_FOUND");
            }

            const enrData = enrollmentSnap.data() || {};
            if (enrData.student_id !== user.uid) {
                throw new Error("FORBIDDEN");
            }

            const existingCompleted: string[] = (enrData.completed_lessons || []).map(String);
            const now = new Date().toISOString();
            const isNew = !existingCompleted.includes(lessonId);
            if (isNew) {
                newCompleted = [...existingCompleted, lessonId];
            } else {
                newCompleted = existingCompleted;
            }

            newProgress = courseProgress(courseData, newCompleted).percent;

            t.update(enrollmentRef, {
                completed_lessons: newCompleted,
                progress: newProgress,
                last_lesson_id: lessonId,
                last_accessed_lesson: lessonId,
                last_accessed: now,
                // when each lesson was finished: feeds the parents' daily page
                ...(isNew ? { completed_at: { ...(enrData.completed_at || {}), [lessonId]: now } } : {}),
                updated_at: now,
            });
        });

        return NextResponse.json({
            success: true,
            progress: newProgress,
            completed_lessons: newCompleted,
        });
    } catch (err: any) {
        await logRouteFailure(request, {
            action: "course_progress_failed",
            category: "course",
            title: "فشل تحديث التقدم الدراسي",
            description: err?.message === "ENROLLMENT_NOT_FOUND" || err?.message === "FORBIDDEN"
                ? "محاولة تحديث تقدم دراسي لكورس غير مشترك فيه"
                : "تعذر تحديث التقدم الدراسي",
            error: err,
        });
        if (err.message === "ENROLLMENT_NOT_FOUND" || err.message === "FORBIDDEN") {
            return NextResponse.json({ error: "غير مصرح لك بتحديث هذا الكورس" }, { status: 403 });
        }
        console.error("Progress update error:", err);
        return NextResponse.json({ error: "فشل تحديث التقدم الدراسي" }, { status: 500 });
    }
}
