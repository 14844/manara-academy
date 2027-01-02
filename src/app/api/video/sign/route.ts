import { adminDb, adminStorage } from "@/lib/firebase/admin";
import { NextResponse } from "next/server";
import { getServerAuth } from "@/lib/server-auth";
import { canReviewCourseContent } from "@/lib/media-security";
import { studentOnVpn, VPN_ON } from "@/lib/vpn";
import { EXAM_RUNNING, runningExam } from "@/lib/exam-attempts";

export async function GET(request: Request) {
    const user = await getServerAuth(request);
    if (!user || user.status === "blocked" || user.status === "suspended") {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (studentOnVpn(request, user)) return NextResponse.json(VPN_ON, { status: 403 });
    if (await runningExam(user)) return NextResponse.json(EXAM_RUNNING, { status: 423 });

    const { searchParams } = new URL(request.url);
    const path = searchParams.get('path');
    const courseId = searchParams.get('courseId');

    if (!path) {
        return NextResponse.json({ error: 'Missing path' }, { status: 400 });
    }

    if (!courseId || !/^[\w-]+$/.test(courseId)) {
        return NextResponse.json({ error: 'Invalid or missing courseId' }, { status: 400 });
    }

    const cleanPath = path.replace(/^\/+/, '');
    if (cleanPath.includes('..') || cleanPath.includes('\0')) {
        return NextResponse.json({ error: 'Invalid path' }, { status: 400 });
    }

    if (user.role !== "admin") {
        if (!cleanPath.startsWith(`courses/${courseId}/`)) {
            return NextResponse.json({ error: 'Path must belong to the specified course' }, { status: 403 });
        }
    }

    // Content reviewers may view course media without enrollment (read-only), still scoped to the course path above.
    if (user.role !== "admin" && !canReviewCourseContent(user)) {
        const enrollment = await adminDb.collection("enrollments").doc(`${user.uid}_${courseId}`).get();
        if (!enrollment.exists || enrollment.data()?.status !== "active") {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }
    }

    try {
        const bucket = adminStorage.bucket();
        const file = bucket.file(cleanPath);

        // Generate a signed URL that expires in 15 minutes (900 seconds)
        const [url] = await file.getSignedUrl({
            version: 'v4',
            action: 'read',
            expires: Date.now() + 15 * 60 * 1000,
        });

        return NextResponse.json({ url });
    } catch {
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
