import { NextResponse } from "next/server";
import { getActiveServerAuth, logRouteFailure } from "@/lib/server-auth";
import { adminDb } from "@/lib/firebase/admin";
import { logServerActivity } from "@/lib/server-activity-logger";

const HOLD_REASONS: Record<string, string> = {
    homework: "لم يسلّم الواجب",
    absence: "متأخر عدد كبير من الحصص",
    other: "سبب آخر",
};

/** Egyptian mobile → international digits for wa.me (01xxxxxxxxx → 201xxxxxxxxx). */
function waNumber(raw: unknown) {
    let d = String(raw || "").replace(/\D/g, "");
    if (d.startsWith("00")) d = d.slice(2);
    if (d.startsWith("0")) d = "2" + d;
    if (d.length === 10 && d.startsWith("1")) d = "20" + d;
    return d.length >= 11 ? d : "";
}

/**
 * POST /api/instructor/students/hold  { studentId, action: "hold" | "release", reasonType?, reasonText?, courseId? }
 * Temporary block of a student from the instructor's course(s). The enrollment keeps all data;
 * status "on_hold" fails every server-side access check (they require status === "active").
 */
export async function POST(request: Request) {
    const user = await getActiveServerAuth(request);
    if (!user || (user.role !== "instructor" && user.role !== "admin")) {
        return NextResponse.json({ error: "غير مصرح لك بإجراء هذه العملية" }, { status: 403 });
    }
    try {
        const body = await request.json().catch(() => ({}));
        const { studentId, courseId, action } = body || {};
        const reasonType = String(body?.reasonType || "");
        const reasonText = String(body?.reasonText || "").trim().slice(0, 300);

        if (!studentId || typeof studentId !== "string" || !/^[\w-]+$/.test(studentId)) {
            return NextResponse.json({ error: "معرّف الطالب غير صالح" }, { status: 400 });
        }
        if (action !== "hold" && action !== "release") {
            return NextResponse.json({ error: "إجراء غير صالح" }, { status: 400 });
        }
        if (courseId !== undefined && courseId !== null && (typeof courseId !== "string" || !/^[\w-]+$/.test(courseId))) {
            return NextResponse.json({ error: "معرّف الكورس غير صالح" }, { status: 400 });
        }
        if (action === "hold") {
            if (!HOLD_REASONS[reasonType]) return NextResponse.json({ error: "اختار سبب الاستبعاد" }, { status: 400 });
            if (reasonType === "other" && reasonText.length < 3) return NextResponse.json({ error: "اكتب السبب" }, { status: 400 });
        }

        let targetCourseIds: string[] = [];
        if (courseId) {
            const courseDoc = await adminDb.collection("courses").doc(courseId).get();
            if (!courseDoc.exists) return NextResponse.json({ error: "الكورس غير موجود" }, { status: 404 });
            if (user.role !== "admin" && courseDoc.data()?.instructor_id !== user.uid) {
                return NextResponse.json({ error: "ليس لديك صلاحية على هذا الكورس" }, { status: 403 });
            }
            targetCourseIds = [courseId];
        } else {
            if (user.role === "admin") return NextResponse.json({ error: "معرّف الكورس مطلوب" }, { status: 400 });
            const coursesSnap = await adminDb.collection("courses").where("instructor_id", "==", user.uid).get();
            targetCourseIds = coursesSnap.docs.map((d) => d.id);
        }
        if (targetCourseIds.length === 0) {
            return NextResponse.json({ error: "لا توجد كورسات مسجلة لهذا المحاضر" }, { status: 400 });
        }

        // Contact number shown to the student: the course instructor's registered phone.
        let contactPhone = "";
        if (action === "hold") {
            const instructorId = user.role === "admin" ? (await adminDb.collection("courses").doc(targetCourseIds[0]).get()).data()?.instructor_id : user.uid;
            if (instructorId) {
                const [pub, priv] = await Promise.all([
                    adminDb.collection("profiles").doc(instructorId).get(),
                    adminDb.collection("profiles_private").doc(instructorId).get(),
                ]);
                contactPhone = waNumber(priv.data()?.phone || pub.data()?.phone);
            }
        }

        const now = new Date().toISOString();
        const refs = targetCourseIds.map((cid) => adminDb.collection("enrollments").doc(`${studentId}_${cid}`));
        const snaps = await adminDb.getAll(...refs);
        const batch = adminDb.batch();
        const changed: string[] = [];
        const byName = user.profile?.full_name || user.email || "المحاضر";
        snaps.forEach((snap, i) => {
            if (!snap.exists) return;
            const st = snap.data()?.status;
            if (action === "hold" && st === "active") {
                batch.update(snap.ref, {
                    status: "on_hold",
                    hold: {
                        reason_type: reasonType,
                        reason: reasonType === "other" ? reasonText : HOLD_REASONS[reasonType],
                        note: reasonType === "other" ? "" : reasonText,
                        at: now,
                        by: user.uid,
                        by_name: byName,
                        contact_phone: contactPhone,
                    },
                    updated_at: now,
                });
                changed.push(targetCourseIds[i]);
            } else if (action === "release" && st === "on_hold") {
                batch.update(snap.ref, { status: "active", hold: null, hold_released_at: now, hold_released_by: user.uid, updated_at: now });
                changed.push(targetCourseIds[i]);
            }
        });
        if (changed.length === 0) {
            return NextResponse.json(
                { error: action === "hold" ? "مفيش اشتراك نشط للطالب ده في كورساتك" : "الطالب مش مستبعد مؤقتاً" },
                { status: 404 },
            );
        }
        await batch.commit();

        await logServerActivity({
            action: action === "hold" ? "student_temp_hold" : "student_temp_hold_released",
            category: "course",
            title: action === "hold" ? "استبعاد طالب مؤقتاً" : "فك الاستبعاد المؤقت",
            description:
                action === "hold"
                    ? `قام "${byName}" باستبعاد الطالب "${studentId}" مؤقتاً من ${changed.length} كورس. السبب: ${reasonType === "other" ? reasonText : HOLD_REASONS[reasonType]}`
                    : `قام "${byName}" بفك الاستبعاد المؤقت عن الطالب "${studentId}" في ${changed.length} كورس`,
            status: "success",
            user_id: user.uid,
            user_name: byName,
            user_email: user.email,
            user_role: user.role,
            target_user_id: studentId,
            metadata: { student_id: studentId, course_ids: changed, reason_type: reasonType || null },
        });

        return NextResponse.json({ success: true, count: changed.length, warnNoPhone: action === "hold" && !contactPhone });
    } catch (err: any) {
        console.error("Hold student error:", err);
        await logRouteFailure(request, {
            action: "instructor_hold_student_failed",
            category: "course",
            title: "فشل الاستبعاد المؤقت",
            description: "تعذر تنفيذ الاستبعاد المؤقت",
            error: err,
            user,
        });
        return NextResponse.json({ error: "حدث خطأ، حاول تاني" }, { status: 500 });
    }
}
