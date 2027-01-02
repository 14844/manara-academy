import { hasDepartment, resolveTeacher } from "@/lib/teacher-auth";
import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { supabaseAdmin, SUPABASE_BUCKET } from "@/lib/supabase/admin";
import { detectImageMime } from "@/lib/media-security";
import { checkRateLimitAsync } from "@/lib/rate-limiter";
import { getServerAuth } from "@/lib/server-auth";
import { GRACE_MS, attemptRef, loadLesson, type Attempt } from "@/lib/exam-attempts";
import { MAX_PHOTOS_PER_QUESTION, MAX_PHOTO_BYTES, parsePhotoPath, photoAllowed } from "@/lib/exam-photos";

export const runtime = "nodejs";

/**
 * Photo answers for essay questions (the student cropped / wrote on it in the browser first).
 * Stored privately in Supabase; only the path is kept (no expiring links). Saved straight onto the running
 * attempt so nothing is lost if time runs out; copied to the submission when the exam is handed in.
 * Seen only by the student, the course's teacher and the admin (GET here).
 */
const ID = /^[\w-]{1,80}$/;
const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

async function runningAttempt(request: Request, courseId: string, lessonId: string, sessionId: string, questionId: string) {
    const user = await getServerAuth(request);
    if (!user || user.status === "blocked" || user.status === "suspended") return { error: "غير مصرح", status: 401 } as const;
    if (![courseId, lessonId, questionId].every((x) => ID.test(x))) return { error: "بيانات غير صالحة", status: 400 } as const;
    const ref = attemptRef(user.uid, lessonId);
    const a = (await ref.get()).data() as (Attempt & { images?: Record<string, string[]> }) | undefined;
    if (!a || a.status !== "in_progress" || a.course_id !== courseId) return { error: "الامتحان مش شغال", status: 409 } as const;
    if (a.session_id !== sessionId) return { error: "الامتحان مفتوح على جهاز تاني", status: 409 } as const;
    if (Date.now() > a.ends_at + GRACE_MS) return { error: "الوقت خلص", status: 409 } as const;
    const found = await loadLesson(courseId, lessonId);
    const q = (found?.lesson?.questions || []).find((x: any) => String(x.id) === questionId);
    if (!photoAllowed(q, found?.lesson?.type)) return { error: "السؤال ده مش بيقبل صور", status: 403 } as const;
    return { user, ref, a };
}

/** POST raw image. Headers: x-course-id, x-lesson-id, x-session-id, x-question-id */
export async function POST(request: Request) {
    const h = (k: string) => request.headers.get(k) || "";
    const r = await runningAttempt(request, h("x-course-id"), h("x-lesson-id"), h("x-session-id"), h("x-question-id"));
    if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
    const { user, ref, a } = r;
    const qid = h("x-question-id");
    if (!(await checkRateLimitAsync(`exam_img_${user.uid}`, 20, 10 * 60)).success) return NextResponse.json({ error: "صور كتير، استنى شوية" }, { status: 429 });
    if ((a.images?.[qid] || []).length >= MAX_PHOTOS_PER_QUESTION) return NextResponse.json({ error: `الحد الأقصى ${MAX_PHOTOS_PER_QUESTION} صور للسؤال` }, { status: 400 });

    const buf = new Uint8Array(await request.arrayBuffer());
    if (!buf.byteLength) return NextResponse.json({ error: "الصورة فاضية" }, { status: 400 });
    if (buf.byteLength > MAX_PHOTO_BYTES) return NextResponse.json({ error: "الصورة أكبر من 5 ميجا" }, { status: 400 });
    const mime = detectImageMime(buf);
    if (!mime || !EXT[mime]) return NextResponse.json({ error: "مسموح بالصور بس" }, { status: 415 });

    const path = `exam-answers/${a.course_id}/${a.lesson_id}/${user.uid}/${randomUUID()}.${EXT[mime]}`;
    const { error } = await supabaseAdmin.storage.from(SUPABASE_BUCKET).upload(path, buf, { contentType: mime, upsert: false });
    if (error) return NextResponse.json({ error: "معرفناش نرفع الصورة، جرّب تاني" }, { status: 500 });

    // the limit is re-checked atomically (two uploads at once can't make it 4)
    const images = await adminDb.runTransaction(async (t) => {
        const cur = ((await t.get(ref)).data()?.images?.[qid] || []) as string[];
        if (cur.length >= MAX_PHOTOS_PER_QUESTION) return null;
        t.update(ref, { [`images.${qid}`]: FieldValue.arrayUnion(path) });
        return [...cur, path];
    });
    if (!images) {
        await supabaseAdmin.storage.from(SUPABASE_BUCKET).remove([path]).catch(() => {});
        return NextResponse.json({ error: `الحد الأقصى ${MAX_PHOTOS_PER_QUESTION} صور للسؤال` }, { status: 400 });
    }
    return NextResponse.json({ images });
}

/** DELETE { courseId, lessonId, sessionId, questionId, path } — the student removes one of his photos before handing in. */
export async function DELETE(request: Request) {
    const b = await request.json().catch(() => ({}));
    const r = await runningAttempt(request, String(b.courseId || ""), String(b.lessonId || ""), String(b.sessionId || ""), String(b.questionId || ""));
    if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
    const qid = String(b.questionId);
    const cur = r.a.images?.[qid] || [];
    if (!cur.includes(b.path)) return NextResponse.json({ images: cur });
    await r.ref.update({ [`images.${qid}`]: FieldValue.arrayRemove(b.path) });
    await supabaseAdmin.storage.from(SUPABASE_BUCKET).remove([b.path]).catch(() => {});
    return NextResponse.json({ images: cur.filter((p) => p !== b.path) });
}

/** GET ?path= — the student himself, the course's teacher, or the admin. */
export async function GET(request: Request) {
    const path = new URL(request.url).searchParams.get("path") || "";
    const p = parsePhotoPath(path);
    if (!p) return new NextResponse("Not found", { status: 404 });
    const user = await getServerAuth(request).catch(() => null);
    if (!user) return new NextResponse("Forbidden", { status: 403 });
    let allowed = user.uid === p.uid || user.role === "admin";
    if (!allowed && (user.role === "instructor" || user.role === "teacher_assistant")) {
        const [c, teacher] = await Promise.all([adminDb.collection("courses").doc(p.courseId).get(), resolveTeacher(user)]);
        allowed = !!teacher && hasDepartment(teacher, ["students", "grading"]) && c.data()?.instructor_id === teacher.uid;
    }
    if (!allowed) return new NextResponse("Forbidden", { status: 403 });
    const { data, error } = await supabaseAdmin.storage.from(SUPABASE_BUCKET).download(path);
    if (error || !data) return new NextResponse("Not found", { status: 404 });
    return new NextResponse(await data.arrayBuffer(), {
        headers: { "Content-Type": data.type || "image/jpeg", "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" },
    });
}
