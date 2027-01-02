"use client"

import { useCallback, useEffect, useRef } from "react"
import { SLOTS } from "@/lib/watch"

const SEND_EVERY = 60_000
const MIN_GAP = 8_000

/**
 * Collects which parts of the video were really played and reports them once a minute, on pause and on leaving.
 * `tick` is called with the current time while the video is playing; a jump (seek) is never counted as watching.
 */
export function useWatchTracker(courseId: string, lessonId: string, enabled: boolean) {
    const s = useRef({ last: -1, at: 0, duration: 0, played: 0, opened: false, cover: new Map<number, number>(), sent: new Set<number>(), pending: new Set<number>(), sentAt: 0 })

    const send = useCallback(
        (force = false) => {
            const w = s.current
            if (!enabled || !w.duration || !lessonId) return
            if (w.opened && !w.pending.size && w.played < 1) return
            if (!force && Date.now() - w.sentAt < MIN_GAP) return
            const slots = [...w.pending]
            const played = w.played
            w.pending = new Set()
            w.played = 0
            w.opened = true
            w.sentAt = Date.now()
            const restore = () => {
                slots.forEach((n) => w.pending.add(n))
                w.played += played
            }
            fetch("/api/courses/watch", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                keepalive: true,
                body: JSON.stringify({ courseId, lessonId, duration: w.duration, position: Math.max(0, w.last), slots, played }),
            })
                .then((r) => {
                    if (r.status >= 500 || r.status === 429) restore()
                })
                .catch(restore)
        },
        [courseId, lessonId, enabled],
    )

    const tick = useCallback((time: number, duration: number) => {
        const w = s.current
        if (!(duration > 1) || !Number.isFinite(time)) return
        const now = Date.now()
        const wall = (now - w.at) / 1000
        const step = time - w.last
        const first = !w.duration
        w.duration = duration
        // normal playback moves forward no faster than 2x the real time (plus a little for uneven ticks)
        if (w.last >= 0 && step > 0 && step <= wall * 2 + 1 && wall < 10) {
            const len = duration / SLOTS
            w.played += Math.min(step, wall)
            for (let t = w.last; t < time; ) {
                const i = Math.min(SLOTS - 1, Math.floor(t / len))
                const end = i === SLOTS - 1 ? time : Math.min(time, (i + 1) * len)
                if (end <= t) break
                const c = (w.cover.get(i) || 0) + (end - t)
                w.cover.set(i, c)
                if (c >= len * 0.5 && !w.sent.has(i)) {
                    w.sent.add(i)
                    w.pending.add(i)
                }
                t = end
            }
        }
        w.last = time
        w.at = now
        return first
    }, [])

    /** Playback stopped: the next tick starts a new stretch. */
    const pause = useCallback(() => {
        s.current.at = 0
        send()
    }, [send])

    useEffect(() => {
        if (!enabled) return
        const i = setInterval(() => send(), SEND_EVERY)
        const hidden = () => document.hidden && send(true)
        document.addEventListener("visibilitychange", hidden)
        window.addEventListener("pagehide", hidden)
        return () => {
            clearInterval(i)
            document.removeEventListener("visibilitychange", hidden)
            window.removeEventListener("pagehide", hidden)
            send(true)
        }
    }, [enabled, send])

    return { tick, pause, send }
}
