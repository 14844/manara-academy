import { adminDb } from "@/lib/firebase/admin";

/**
 * What is inside the lessons. Server only.
 *
 * courses/{id} is open to every visitor, so its lessons carry the outline alone: title, type, length and how many
 * questions. Everything else (description, instructions, exam and in-video questions) lives in
 * courses/{id}/private/content as { [lessonId]: {...} }, next to private/media (files) and the answer keys.
 */
const OUTLINE = ["id", "title", "type", "duration"] as const;
/** kept in their own private documents, never here */
const ELSEWHERE = ["video_path", "url", "file_path", "correctAnswer", "answers", "questions_count", "video_questions_count"];

type Lesson = Record<string, any>;
export type CourseContent = Record<string, Lesson>;

export const contentRef = (courseId: string) => adminDb.doc(`courses/${courseId}/private/content`);

export async function loadContent(courseId: string): Promise<CourseContent> {
    return ((await contentRef(courseId).get()).data() || {}) as CourseContent;
}

/** The course with its lessons complete again. A course saved before the split still has them inline. */
export function withContent<T extends Record<string, any>>(course: T, content: CourseContent): T {
    return {
        ...course,
        modules: (course.modules || []).map((m: any) => ({
            ...m,
            lessons: (m.lessons || []).map((l: Lesson) => ({ ...l, ...(content[String(l.id)] || {}) })),
        })),
    };
}

/** Complete modules → the public outline + the private content. */
export function splitContent(modules: any[]): { outline: any[]; content: CourseContent } {
    const content: CourseContent = {};
    const pick = (o: Lesson, keys: readonly string[]) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
    const outline = (modules || []).map((m: any, mi: number) => ({
        ...pick(m, ["id", "title"]),
        lessons: (m.lessons || []).map((l: Lesson, li: number) => {
            const lesson: Lesson = { ...l, id: l.id ?? `${m.id ?? mi}_${li}` };
            const inside = Object.fromEntries(Object.entries(lesson).filter(([k, v]) => v !== undefined && !ELSEWHERE.includes(k) && !(OUTLINE as readonly string[]).includes(k)));
            if (Object.keys(inside).length) content[String(lesson.id)] = inside;
            return {
                ...pick(lesson, OUTLINE),
                ...(lesson.questions?.length ? { questions_count: lesson.questions.length } : {}),
                ...(lesson.video_questions?.length ? { video_questions_count: lesson.video_questions.length } : {}),
            };
        }),
    }));
    return { outline, content };
}

/** Exam questions as a student may see them (the key is stored apart; this is a second lock). */
export const questionsForStudent = (lesson: Lesson | null | undefined) =>
    ((lesson?.questions || []) as any[]).map(({ correctAnswer, answers, ...q }) => q);

/** Lessons for someone inside the course: texts yes, questions only as a count (an exam hands them out when it starts). */
export function lessonsForViewer(course: Record<string, any>): any[] {
    return (course.modules || []).map((m: any) => ({
        ...m,
        lessons: (m.lessons || []).map(({ questions, video_questions, ...l }: Lesson) => ({
            ...l,
            questions_count: questions?.length ?? l.questions_count ?? 0,
            video_questions_count: video_questions?.length ?? l.video_questions_count ?? 0,
        })),
    }));
}
