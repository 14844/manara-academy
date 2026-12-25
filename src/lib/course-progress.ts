/**
 * The ONE place a student's course progress is worked out: finished lessons that are still in the
 * course, out of every lesson in the course right now. Adding lessons lowers it, deleting raises it.
 * Never show the `progress` stored on the enrollment: it is only a snapshot from the last finished lesson.
 */
export interface CourseProgress {
    done: number
    total: number
    percent: number
}

export function courseLessons(course: any): any[] {
    return (course?.modules || []).flatMap((m: any) => m?.lessons || []).filter(Boolean)
}

export function courseProgress(course: any, completed: unknown): CourseProgress {
    // lesson ids are numbers in some courses and strings in others
    const ids = new Set(courseLessons(course).map((l) => String(l.id)))
    const done = new Set((Array.isArray(completed) ? completed : []).map(String).filter((id) => ids.has(id))).size
    const total = ids.size
    // 199 of 200 is 99%, never a rounded-up 100%
    const percent = total === 0 ? 0 : done === total ? 100 : Math.min(99, Math.round((done / total) * 100))
    return { done, total, percent }
}

/** Average progress over enrollments; `courseOf` returns the course document of a course id. */
export function averageProgress(enrollments: any[], courseOf: (courseId: string) => any): number {
    if (enrollments.length === 0) return 0
    return Math.round(enrollments.reduce((sum, e) => sum + courseProgress(courseOf(e.course_id), e.completed_lessons).percent, 0) / enrollments.length)
}
