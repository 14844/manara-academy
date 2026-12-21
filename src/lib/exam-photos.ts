/** Photo answers for essay questions. */

export const MAX_PHOTOS_PER_QUESTION = 3
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024

/** Teacher's choice per question; when unset: on for homework, off for exams (a photo could be taken from the book). */
export function photoAllowed(q: { type?: string; photo?: boolean } | null | undefined, kind: string | undefined): boolean {
    if (!q || q.type !== "essay") return false
    if (typeof q.photo === "boolean") return q.photo
    return kind === "assignment"
}

/** exam-answers/{courseId}/{lessonId}/{studentId}/{file} */
export function parsePhotoPath(p: unknown): { courseId: string; lessonId: string; uid: string } | null {
    if (typeof p !== "string") return null
    const m = p.match(/^exam-answers\/([\w-]{1,80})\/([\w-]{1,80})\/([\w-]{1,128})\/[\w-]{8,64}\.(jpg|png|webp)$/)
    return m ? { courseId: m[1], lessonId: m[2], uid: m[3] } : null
}
