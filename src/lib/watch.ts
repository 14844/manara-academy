/**
 * How much of a video a student really watched. The video is cut into 100 parts; a part counts only when it was
 * played (jumping ahead leaves holes). The server caps every report by the time that really passed on ITS clock,
 * so a faked request can't claim more than the student could have watched.
 */
export const SLOTS = 100
const MAX_RATE = 2 // fastest speed in the player
const MAX_GAP_SEC = 600

export type WatchDoc = {
    student_id: string
    course_id: string
    lesson_id: string
    instructor_id: string
    duration: number
    /** 100 characters, "1" = this part was played */
    slots: string
    percent: number
    /** real seconds spent watching, repeats included */
    seconds: number
    position: number
    first_at: number
    last_at: number
}
export type WatchReport = { duration: number; position: number; slots: number[]; played: number }

const EMPTY = "0".repeat(SLOTS)
const num = (v: unknown, max: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(max, v)) : 0)

export function cleanReport(b: any): WatchReport | null {
    const duration = num(b?.duration, 86_400)
    if (duration < 1) return null
    const slots = (Array.isArray(b?.slots) ? b.slots.slice(0, SLOTS) : []).filter((n: unknown) => Number.isInteger(n) && (n as number) >= 0 && (n as number) < SLOTS) as number[]
    return { duration, position: Math.min(duration, num(b?.position, 86_400)), slots: [...new Set(slots)], played: num(b?.played, 86_400) }
}

export function mergeWatch(prev: Pick<WatchDoc, "duration" | "slots" | "seconds" | "first_at" | "last_at"> | null, r: WatchReport, now: number) {
    // the teacher replaced the video with another one: start counting again
    const same = !!prev && Math.abs(prev.duration - r.duration) <= Math.max(2, prev.duration * 0.03)
    const slots = (same ? prev.slots : EMPTY).padEnd(SLOTS, "0").slice(0, SLOTS).split("")
    // the first report only opens the record; time starts counting from there
    const elapsed = prev ? Math.min(MAX_GAP_SEC, Math.max(0, (now - prev.last_at) / 1000)) : 0
    let budget = prev ? Math.ceil(((elapsed + 5) * MAX_RATE) / (r.duration / SLOTS)) + 1 : 0
    for (const i of r.slots) {
        if (slots[i] === "1") continue
        if (budget-- <= 0) break
        slots[i] = "1"
    }
    return {
        duration: same ? prev.duration : r.duration,
        slots: slots.join(""),
        percent: Math.round((slots.filter((c) => c === "1").length / SLOTS) * 100),
        seconds: Math.round((same ? prev.seconds : 0) + (prev ? Math.min(r.played, elapsed + 5) : 0)),
        position: Math.round(r.position),
        first_at: prev?.first_at || now,
        last_at: now,
    }
}
