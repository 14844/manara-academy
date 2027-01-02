"use client"

import { useEffect, useState } from "react"

/**
 * While an exam is open in one tab, every other tab of the platform in the same browser closes its content.
 * The browser's own lock is used, so a closed or crashed exam tab never leaves the others stuck.
 * This is for clarity only: the real block (any tab, any device) is runningExam() on the server.
 */
const NAME = "manara_exam"
let mine = false

const channel = () => (typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(NAME))
const announce = () => {
    const c = channel()
    c?.postMessage("check")
    c?.close()
}

/** This tab is the exam tab until the returned function is called. */
export function holdExamTab(): () => void {
    mine = true
    const stop = new AbortController()
    let release = () => {}
    const until = new Promise<void>((r) => (release = r))
    navigator.locks
        ?.request(NAME, { signal: stop.signal }, () => {
            announce()
            return until
        })
        .catch(() => {})
    return () => {
        mine = false
        stop.abort()
        release()
        setTimeout(announce, 50)
    }
}

/** True while an exam is open in another tab. */
export function useExamElsewhere(): boolean {
    const [locked, setLocked] = useState(false)
    useEffect(() => {
        if (!navigator.locks) return
        let alive = true
        const check = () =>
            navigator.locks
                .query()
                .then((s) => alive && setLocked(!mine && !!s.held?.some((l) => l.name === NAME)))
                .catch(() => {})
        check()
        const c = channel()
        if (c) c.onmessage = check
        window.addEventListener("focus", check)
        document.addEventListener("visibilitychange", check)
        const i = locked ? setInterval(check, 2000) : undefined
        return () => {
            alive = false
            c?.close()
            clearInterval(i)
            window.removeEventListener("focus", check)
            document.removeEventListener("visibilitychange", check)
        }
    }, [locked])
    return locked
}

export type RunningExam = { courseId: string; lessonId: string; title: string }
const EVENT = "manara:exam"

/** Tells the course page in this tab that an exam started (or null: it was handed in). */
export const tellExam = (exam: RunningExam | null) => window.dispatchEvent(new CustomEvent(EVENT, { detail: exam }))

export function onExam(fn: (exam: RunningExam | null) => void): () => void {
    const h = (e: Event) => fn((e as CustomEvent).detail)
    window.addEventListener(EVENT, h)
    return () => window.removeEventListener(EVENT, h)
}
