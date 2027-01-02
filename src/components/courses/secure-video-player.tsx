"use client"

import { useEffect, useRef, useState, useCallback } from "react"
import {
    Play,
    Pause,
    Volume2,
    VolumeX,
    Maximize,
    Minimize,
    Loader2,
    RotateCcw,
    RotateCw,
    Settings,
    ShieldAlert,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Slider } from "@/components/ui/slider"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { motion, AnimatePresence } from "framer-motion"
import { useWatchTracker } from "@/components/courses/use-watch-tracker"

// ── YouTube IFrame API types ──────────────────────────────────────────────────
declare global {
    interface Window {
        YT: {
            Player: new (
                el: HTMLElement | string,
                opts: {
                    videoId: string,
                    width?: string | number,
                    height?: string | number,
                    playerVars?: Record<string, unknown>,
                    events?: {
                        onReady?: (e: { target: YTPlayer }) => void
                        onStateChange?: (e: { data: number }) => void
                        onError?: (e: { data: number }) => void
                    }
                }
            ) => YTPlayer
            PlayerState: { PLAYING: number; PAUSED: number; ENDED: number }
        }
        onYouTubeIframeAPIReady: () => void
    }
}

interface YTPlayer {
    playVideo(): void
    pauseVideo(): void
    seekTo(seconds: number, allowSeekAhead: boolean): void
    getCurrentTime(): number
    getDuration(): number
    setVolume(vol: number): void
    mute(): void
    unMute(): void
    setPlaybackRate(rate: number): void
    destroy(): void
    getPlayerState(): number
    getIframe(): HTMLIFrameElement
}

// ─────────────────────────────────────────────────────────────────────────────

interface SecureVideoPlayerProps {
    courseId: string
    lessonId: string
    /** لا يُرسل videoPath للـ client - يُستبدل بـ API token */
    videoPath?: string
    userEmail?: string
    studentId?: string
    /** Questions that pop up mid-video (public part only — answers are checked on the server). */
    questionCount?: number
}

export type VideoQuestion = { id: string; time: number; question: string; options: string[] }

/** فك تشفير الـ token القادم من الـ API */
function decodeToken(token: string): string {
    try {
        return atob(token)
    } catch (e) {
        console.error("Token decode error:", e)
        return ""
    }
}

export function SecureVideoPlayer({
    courseId,
    lessonId,
    userEmail,
    studentId,
    questionCount = 0,
}: SecureVideoPlayerProps) {
    // ── Refs ─────────────────────────────────────────────────────────────────
    const containerRef = useRef<HTMLDivElement>(null)
    const videoRef = useRef<HTMLVideoElement>(null)
    const ytPlayerRef = useRef<YTPlayer | null>(null)
    const ytContainerRef = useRef<HTMLDivElement>(null)
    const ytReadyRef = useRef(false)
    // الـ videoId يُخزّن في ref فقط - لا يدخل الـ React state ولا يُعرض في الـ DOM
    const ytVideoIdRef = useRef<string | null>(null)
    const srcSetRef = useRef(false)
    /** where to continue from (loaded with the video link, used once) */
    const resumeRef = useRef(0)
    const watchOpened = useRef(false)
    const tokenAt = useRef(0)
    const [reload, setReload] = useState(0)
    const [track, setTrack] = useState(false)
    const watch = useWatchTracker(courseId, String(lessonId || ""), track)

    // ── State ─────────────────────────────────────────────────────────────────
    const [isPlaying, setIsPlaying] = useState(false)
    const [currentTime, setCurrentTime] = useState(0)
    const [duration, setDuration] = useState(0)
    const [volume, setVolume] = useState(1)
    const [isMuted, setIsMuted] = useState(false)
    const [playbackRate, setPlaybackRate] = useState(1)
    const [isFullscreen, setIsFullscreen] = useState(false)
    const [showControls, setShowControls] = useState(true)
    const [videoType, setVideoType] = useState<"youtube" | "drive" | "direct" | "stream" | null>(null)
    const [directVideoUrl, setDirectVideoUrl] = useState<string | null>(null)
    const [isLoading, setIsLoading] = useState(true)
    const [blobUrl, setBlobUrl] = useState<string | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [isBlocked, setIsBlocked] = useState(false)
    const [blockReason, setBlockReason] = useState("")
    const [ytReady, setYtReady] = useState(false)
    const [ytPlayerReady, setYtPlayerReady] = useState(false)
    const [diagInfo, setDiagInfo] = useState<string>("")

    // ── In-video questions ───────────────────────────────────────────────────
    const [questions, setQuestions] = useState<VideoQuestion[]>([])
    const questionsAskedAt = useRef(0)
    const [solved, setSolved] = useState<Set<string> | null>(null)
    const [activeQ, setActiveQ] = useState<VideoQuestion | null>(null)
    const activeQRef = useRef<VideoQuestion | null>(null)
    const [picked, setPicked] = useState<number | null>(null)
    const [qState, setQState] = useState<"idle" | "checking" | "wrong" | "right">("idle")
    const sortedQs = [...questions].sort((a, b) => a.time - b.time)

    // ── Derived ───────────────────────────────────────────────────────────────
    const youtubeId = ytVideoIdRef.current
    const isDrive = videoType === "drive"
    const isNativeVideo = videoType === "direct"

    // ══════════════════════════════════════════════════════════════════════════
    // 1. جلب الـ video token من الـ API (الـ videoPath لا يُرسل للـ client)
    // ══════════════════════════════════════════════════════════════════════════
    useEffect(() => {
        if (!courseId || !lessonId) {
            setError("معرّف الدرس غير متاح")
            setIsLoading(false)
            return
        }
        setIsLoading(true)
        setError(null)
        setYtReady(false)
        setVideoType(null)
        ytVideoIdRef.current = null
        ytReadyRef.current = false
        srcSetRef.current = false

        async function fetchToken() {
            try {
                // استخدام URL مطلق لضمان عدم حدوث مشاكل في المسارات المشفرة
                const url = new URL("/api/video/token", window.location.origin)
                url.searchParams.set("courseId", courseId)
                url.searchParams.set("lessonId", lessonId)

                const [res, saved] = await Promise.all([
                    fetch(url.toString(), { cache: 'no-store' }),
                    reload
                        ? null
                        : fetch(`/api/courses/watch?${new URLSearchParams({ courseId, lessonId: String(lessonId) })}`, { cache: "no-store" })
                              .then((r) => (r.ok ? r.json() : null))
                              .catch(() => null),
                ])
                tokenAt.current = Date.now()
                if (saved) {
                    resumeRef.current = Number(saved.position) || 0
                    setTrack(!!saved.track)
                }
                if (!res.ok) {
                    const data = await res.json().catch(() => ({}))
                    setError(data.error || "لا يوجد فيديو متاح حالياً")
                    setIsLoading(false)
                    return
                }
                const data = await res.json()

                if (data.type === "youtube") {
                    const decoded = decodeToken(data.token)
                    if (decoded) {
                        ytVideoIdRef.current = decoded
                        setVideoType("youtube")
                    } else {
                        setError("خطأ في فك تشفير بيانات يوتيوب")
                        setIsLoading(false)
                    }
                } else if (data.type === "direct" || data.type === "drive" || data.type === "stream") {
                    setDirectVideoUrl(data.url)
                    setVideoType(data.type as any)
                    setIsLoading(false)
                } else {
                    setError("تنسيق الفيديو غير مدعوم")
                    setIsLoading(false)
                }
            } catch (err) {
                console.error("Token error:", err)
                setError("فشل الاتصال بخادم المحتوى. تأكد من اتصالك بالإنترنت.")
                setIsLoading(false)
            }
        }
        fetchToken()
        return () => {
            if (blobUrl) {
                URL.revokeObjectURL(blobUrl)
                setBlobUrl(null)
            }
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [courseId, lessonId, reload])

    // ══════════════════════════════════════════════════════════════════════════
    // 2. تحميل YouTube IFrame API وتهيئة المشغّل
    // ══════════════════════════════════════════════════════════════════════════
    useEffect(() => {
        if (!youtubeId || videoType !== "youtube") return

        let timeout: NodeJS.Timeout
        let retryCount = 0
        const maxRetries = 10

        const initPlayer = () => {
            if (ytReadyRef.current) return

            if (!ytContainerRef.current) {
                if (retryCount < maxRetries) {
                    retryCount++
                    timeout = setTimeout(initPlayer, 200)
                } else {
                    setError("تعذر تهيئة مشغل الفيديو (حاوية مفقودة)")
                    setIsLoading(false)
                }
                return
            }

            ytReadyRef.current = true

            try {
                const player = new window.YT.Player(ytContainerRef.current, {
                    width: '100%',
                    height: '100%',
                    videoId: youtubeId,
                    playerVars: {
                        origin: window.location.protocol + "//" + window.location.host,
                        rel: 0,
                        modestbranding: 1,
                        disablekb: 1,
                        fs: 0,
                        iv_load_policy: 3,
                        cc_load_policy: 0,
                        controls: 0,
                        showinfo: 0,
                        playsinline: 1,
                        enablejsapi: 1,
                        start: Math.floor(resumeRef.current),
                    },
                    events: {
                        onReady: (e) => {
                            ytPlayerRef.current = e.target
                            const dur = e.target.getDuration()
                            setDuration(dur > 0 ? dur : 0)
                            setIsLoading(false)
                            setYtReady(true)
                            e.target.setVolume(volume * 100)
                        },
                        onStateChange: (e) => {
                            const YT = window.YT.PlayerState
                            if (e.data === YT.PLAYING) {
                                setIsPlaying(true)
                                const dur = ytPlayerRef.current?.getDuration() ?? 0
                                setDuration(dur)
                            } else if (e.data === YT.PAUSED || e.data === YT.ENDED) {
                                setIsPlaying(false)
                            }
                        },
                        onError: (e: { data: number }) => {
                            console.error("YouTube Player Error:", e.data)
                            setError("حدث خطأ في مشغل يوتيوب (رمز: " + e.data + ")")
                            setIsLoading(false)
                        }
                    },
                })
            } catch (err) {
                console.error("YT Player Init Error:", err)
                setError("فشل في تشغيل المحرك الآمن للفيديو")
                setIsLoading(false)
            }
        }

        // إيقاف التحميل إذا استغرق طويلاً (Fail-safe)
        const loadingTimeout = setTimeout(() => {
            if (!ytReadyRef.current) {
                setError("استغرق تحميل الفيديو وقتاً طويلاً. يرجى التنشيط.")
                setIsLoading(false)
            }
        }, 10000)

        if (window.YT?.Player) {
            initPlayer()
        } else {
            const checkYT = setInterval(() => {
                if (window.YT?.Player) {
                    clearInterval(checkYT)
                    initPlayer()
                }
            }, 500)

            // احتياطاً إذا لم يتم تحميل السكريبت أبداً
            if (!document.getElementById("yt-api-script")) {
                const script = document.createElement("script")
                script.id = "yt-api-script"
                script.src = "https://www.youtube.com/iframe_api"
                document.head.appendChild(script)
            }

            const oldReady = window.onYouTubeIframeAPIReady
            window.onYouTubeIframeAPIReady = () => {
                if (typeof oldReady === "function") oldReady()
                initPlayer()
            }

            timeout = setTimeout(() => clearInterval(checkYT), 10000)
        }

        return () => {
            if (timeout) clearTimeout(timeout)
            if (loadingTimeout) clearTimeout(loadingTimeout)
            ytReadyRef.current = false
            try {
                if (ytPlayerRef.current) {
                    ytPlayerRef.current.destroy()
                }
            } catch (e) {
                console.error("Error destroying YT player:", e)
            }
            ytPlayerRef.current = null
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [youtubeId, videoType])

    // ══════════════════════════════════════════════════════════════════════════
    // 3. تتبع الوقت الحالي لفيديو يوتيوب (polling)
    // ══════════════════════════════════════════════════════════════════════════
    useEffect(() => {
        if (!youtubeId || !ytReady) return
        const interval = setInterval(() => {
            const t = ytPlayerRef.current?.getCurrentTime() ?? 0
            setCurrentTime(t)
        }, 500)
        return () => clearInterval(interval)
    }, [youtubeId, ytReady])

    // ══════════════════════════════════════════════════════════════════════════
    // 4. Resume – native video
    // ══════════════════════════════════════════════════════════════════════════
    useEffect(() => {
        if (!videoRef.current || !directVideoUrl || isLoading || videoType === "stream") return;

        // فيديوهات تقليدية (Direct/Drive)
        videoRef.current.src = directVideoUrl;
    }, [directVideoUrl, isLoading, videoType]);

    // ══════════════════════════════════════════════════════════════════════════
    // 5. نسبة المشاهدة ومكان الوقوف (السيرفر بيراجعها: src/lib/watch.ts)
    // ══════════════════════════════════════════════════════════════════════════
    const { tick, pause: pauseWatch, send: sendWatch } = watch
    useEffect(() => {
        if (!(duration > 1)) return
        // opens the record, so a lesson that was opened and never played shows as 0%
        if (!watchOpened.current) {
            watchOpened.current = true
            tick(resumeRef.current || currentTime, duration)
            sendWatch(true)
        }
        if (isPlaying) tick(currentTime, duration)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [currentTime, duration, isPlaying])
    useEffect(() => {
        if (!isPlaying && watchOpened.current) pauseWatch()
    }, [isPlaying, pauseWatch])

    // ══════════════════════════════════════════════════════════════════════════
    // 6. حمايات Anti-Capture الشاملة
    // ══════════════════════════════════════════════════════════════════════════
    const pauseAny = useCallback(() => {
        videoRef.current?.pause()
        ytPlayerRef.current?.pauseVideo()
        setIsPlaying(false)
    }, [])

    useEffect(() => {
        // أ) تغيير التاب / إخفاء الصفحة فقط (وليس فتح DevTools أو النقر خارج المتصفح)
        const onVisibility = () => {
            if (document.visibilityState === "hidden") {
                pauseAny()
                setIsBlocked(true)
                setBlockReason("تم إيقاف الفيديو لأنك انتقلت لتاب أو تطبيق آخر. المحتوى محمي.")
            } else {
                setIsBlocked(false)
            }
        }

        // ج) حماية الهواتف عند سحب القائمة العلوية أو فتح نافذة أخرى
        const onWindowBlur = () => {
            if (document.activeElement instanceof HTMLIFrameElement) {
                return
            }
            
            pauseAny()
            setIsBlocked(true)
            setBlockReason("تم حجب المحتوى مؤقتاً لخروجك من نافذة الدرس. سيعود الفيديو بمجرد عودتك.")
        }

        const onWindowFocus = () => {
            // فك الحجب تلقائياً فقط إذا كان السبب هو مغادرة النافذة (وليس محاولة تصوير)
            setIsBlocked((prev) => {
                if (prev) {
                    // إذا كان السبب البدء بكلمة "تم حجب المحتوى مؤقتاً" (الخاصة بالـ blur و visibility)
                    // سنقوم بفك الحجب تلقائياً عند العودة
                    return false 
                }
                return prev
            })
        }

        // ب) اختصارات لقطة الشاشة وتسجيلها
        const onKey = (e: KeyboardEvent) => {
            const isWinSnip = (e.key === "S" || e.key === "s") && e.shiftKey && (e.metaKey || e.ctrlKey)
            const isMacSnip = e.key === "4" && e.shiftKey && e.metaKey
            const isPrint = e.key === "PrintScreen"
            const isWinKey = e.key === "Meta" || e.key === "OS"

            if (isWinSnip || isMacSnip || isPrint || isWinKey) {
                e.preventDefault()
                pauseAny()
                setIsBlocked(true)
                setBlockReason("تم حجب المحتوى وقائياً. استخدام أدوات لقطة الشاشة أو تسجيل الشاشة محظور.")
            }
        }

        // ج) حجب مشاركة الشاشة عبر WebRTC
        if (navigator.mediaDevices && (navigator.mediaDevices as unknown as Record<string, unknown>).getDisplayMedia) {
            ; (navigator.mediaDevices as unknown as Record<string, unknown>).getDisplayMedia = async (..._args: unknown[]) => {
                pauseAny()
                setIsBlocked(true)
                setBlockReason("مشاركة الشاشة غير مسموح بها أثناء مشاهدة الدروس.")
                throw new Error("Screen sharing blocked by security policy")
            }
        }

        document.addEventListener("visibilitychange", onVisibility)
        window.addEventListener("blur", onWindowBlur)
        window.addEventListener("focus", onWindowFocus)
        window.addEventListener("keydown", onKey, { capture: true })

        return () => {
            document.removeEventListener("visibilitychange", onVisibility)
            window.removeEventListener("blur", onWindowBlur)
            window.removeEventListener("focus", onWindowFocus)
            window.removeEventListener("keydown", onKey, { capture: true })
        }
    }, [pauseAny])

    // ══════════════════════════════════════════════════════════════════════════
    // 7. إخفاء أدوات المطور (DevTools detection)
    // ══════════════════════════════════════════════════════════════════════════
    useEffect(() => {
        let devtoolsOpen = false
        const threshold = 250 // Increased from 160 to allow for Windows scaling/sidebars

        const checkDevTools = () => {
            if (document.fullscreenElement) return

            const widthDiffNum = window.outerWidth - window.innerWidth
            const heightDiffNum = window.outerHeight - window.innerHeight
            const opened = widthDiffNum > threshold || heightDiffNum > threshold

            if (opened && !devtoolsOpen) {
                devtoolsOpen = true
                pauseAny()
                setIsBlocked(true)
                setBlockReason("تم إيقاف الفيديو. أدوات المطور (DevTools) مفتوحة. أغلقها للمتابعة.")
            } else if (!opened && devtoolsOpen) {
                devtoolsOpen = false
                setIsBlocked(false)
            }
        }

        const interval = setInterval(checkDevTools, 1000)
        return () => clearInterval(interval)
    }, [pauseAny])

    // ══════════════════════════════════════════════════════════════════════════
    // 8. أزرار التحكم
    // ══════════════════════════════════════════════════════════════════════════
    // Load the questions and which of them this student already solved
    useEffect(() => {
        setActiveQ(null)
        activeQRef.current = null
        setQuestions([])
        if (!questionCount) {
            setSolved(new Set())
            return
        }
        setSolved(null)
        let alive = true
        questionsAskedAt.current = Date.now()
        const load = () => {
            fetch(`/api/courses/video-questions?courseId=${encodeURIComponent(courseId)}&lessonId=${encodeURIComponent(lessonId)}`, { cache: "no-store" })
                .then((r) => (r.ok ? r.json() : Promise.reject()))
                .then((d) => {
                    if (!alive) return
                    setQuestions(d.questions || [])
                    setSolved(new Set(d.solved || []))
                })
                .catch(() => alive && setTimeout(load, 3000))
        }
        load()
        return () => {
            alive = false
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [courseId, lessonId, questionCount])

    const seekRaw = (t: number) => {
        if (ytPlayerRef.current && typeof ytPlayerRef.current.seekTo === "function") ytPlayerRef.current.seekTo(t, true)
        else if (videoRef.current) videoRef.current.currentTime = t
        setCurrentTime(t)
    }

    // Gate: the first unsolved question whose time has been reached (or skipped past) stops the video.
    useEffect(() => {
        if (!questionCount || activeQRef.current) return
        if (videoType !== "youtube" && videoType !== "direct") return
        // a few seconds of grace while the questions load (the video goes back to the first open one),
        // then it waits for them, so blocking the request doesn't skip the questions
        if (!solved) {
            if (Date.now() - questionsAskedAt.current > 10_000) pauseAny()
            return
        }
        const pending = sortedQs.find((q) => !solved?.has(q.id))
        if (!pending || currentTime + 0.3 < pending.time) return
        pauseAny()
        seekRaw(pending.time)
        activeQRef.current = pending
        setActiveQ(pending)
        setPicked(null)
        setQState("idle")
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [currentTime, solved, videoType])

    const submitAnswer = async () => {
        if (!activeQ || picked === null || qState === "checking") return
        setQState("checking")
        try {
            const res = await fetch("/api/courses/video-questions", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ courseId, lessonId, questionId: activeQ.id, answer: picked }),
            })
            const d = await res.json().catch(() => ({}))
            if (!res.ok) throw new Error(d.error)
            if (d.correct) {
                setQState("right")
                setSolved(new Set(d.solved || []))
                setTimeout(() => {
                    activeQRef.current = null
                    setActiveQ(null)
                    if (ytPlayerRef.current) ytPlayerRef.current.playVideo()
                    else videoRef.current?.play().catch(() => {})
                }, 900)
            } else {
                setQState("wrong")
            }
        } catch {
            setQState("idle")
        }
    }

    const togglePlay = useCallback(() => {
        if (activeQRef.current) return
        if (youtubeId && ytPlayerRef.current) {
            if (isPlaying) ytPlayerRef.current.pauseVideo()
            else ytPlayerRef.current.playVideo()
        } else if (videoRef.current) {
            if (isPlaying) {
                videoRef.current.pause()
            } else {
                const playPromise = videoRef.current.play()
                if (playPromise !== undefined) {
                    playPromise.catch((error) => {
                        if (error.name !== "AbortError") {
                            console.error("Video play failed:", error)
                        }
                    })
                }
            }
        }
    }, [isPlaying, youtubeId])

    const handleSeek = (value: number[]) => {
        const t = value[0]
        if (youtubeId && ytPlayerRef.current) {
            if (typeof ytPlayerRef.current.seekTo === "function") {
                ytPlayerRef.current.seekTo(t, true)
            }
            setCurrentTime(t)
        } else if (videoRef.current) {
            videoRef.current.currentTime = t
            setCurrentTime(t)
        }
    }

    const toggleMute = () => {
        if (youtubeId && ytPlayerRef.current) {
            if (isMuted) ytPlayerRef.current.unMute()
            else ytPlayerRef.current.mute()
        } else if (videoRef.current) {
            videoRef.current.muted = !isMuted
        }
        setIsMuted(!isMuted)
    }

    const handleVolumeChange = (value: number[]) => {
        const v = value[0]
        if (youtubeId && ytPlayerRef.current) ytPlayerRef.current.setVolume(v * 100)
        else if (videoRef.current) {
            videoRef.current.volume = v
            videoRef.current.muted = v === 0
        }
        setVolume(v)
        setIsMuted(v === 0)
    }

    const handlePlaybackRateChange = (rate: number) => {
        if (youtubeId && ytPlayerRef.current) ytPlayerRef.current.setPlaybackRate(rate)
        else if (videoRef.current) videoRef.current.playbackRate = rate
        setPlaybackRate(rate)
    }

    const skip = (sec: number) => {
        if (youtubeId && ytPlayerRef.current) {
            if (typeof ytPlayerRef.current.getCurrentTime === "function" && typeof ytPlayerRef.current.seekTo === "function") {
                const next = (ytPlayerRef.current.getCurrentTime() ?? 0) + sec
                ytPlayerRef.current.seekTo(Math.max(0, next), true)
            }
        } else if (videoRef.current) {
            videoRef.current.currentTime += sec
        }
    }

    const toggleFullscreen = () => {
        if (!containerRef.current) return
        if (!document.fullscreenElement) {
            containerRef.current.requestFullscreen().catch(() => { })
            setIsFullscreen(true)
        } else {
            document.exitFullscreen()
            setIsFullscreen(false)
        }
    }

    const formatTime = (t: number) => {
        const m = Math.floor(t / 60)
        const s = Math.floor(t % 60)
        return `${m}:${s.toString().padStart(2, "0")}`
    }

    // ── Keyboard shortcuts ────────────────────────────────────────────────────
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (document.activeElement?.tagName === "INPUT" || document.activeElement?.tagName === "TEXTAREA") return
            switch (e.key.toLowerCase()) {
                case " ": case "k": e.preventDefault(); togglePlay(); break
                case "f": e.preventDefault(); toggleFullscreen(); break
                case "m": e.preventDefault(); toggleMute(); break
                case "j": case "arrowleft": e.preventDefault(); skip(-10); break
                case "l": case "arrowright": e.preventDefault(); skip(10); break
                case "arrowup": e.preventDefault(); handleVolumeChange([Math.min(1, volume + 0.1)]); break
                case "arrowdown": e.preventDefault(); handleVolumeChange([Math.max(0, volume - 0.1)]); break
            }
        }
        window.addEventListener("keydown", onKey)
        return () => window.removeEventListener("keydown", onKey)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [togglePlay, volume])

    // ── Auto-hide controls ────────────────────────────────────────────────────
    useEffect(() => {
        let t: NodeJS.Timeout
        const show = () => {
            setShowControls(true)
            clearTimeout(t)
            t = setTimeout(() => { if (isPlaying) setShowControls(false) }, 3000)
        }
        const el = containerRef.current
        el?.addEventListener("mousemove", show)
        el?.addEventListener("touchstart", show)
        return () => {
            el?.removeEventListener("mousemove", show)
            el?.removeEventListener("touchstart", show)
            clearTimeout(t)
        }
    }, [isPlaying])

    // ══════════════════════════════════════════════════════════════════════════
    // RENDER
    // ══════════════════════════════════════════════════════════════════════════
    return (
        <div
            ref={containerRef}
            className="relative aspect-video bg-black rounded-xl overflow-hidden shadow-2xl group select-none"
            onContextMenu={(e) => e.preventDefault()}
        >
            {/* ── Loading ─────────────────────────────────────────────────── */}
            {isLoading && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-zinc-900 text-white z-50">
                    <Loader2 className="h-10 w-10 animate-spin text-primary" />
                    <p className="text-sm opacity-60">جاري تأمين المحتوى المعرفي...</p>
                </div>
            )}

            {/* ── Error ───────────────────────────────────────────────────── */}
            {!isLoading && error && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-zinc-900 text-white p-6 text-center z-50">
                    <ShieldAlert className="h-12 w-12 text-destructive animate-pulse" />
                    <div className="space-y-1">
                        <p className="text-sm font-bold font-arabic">{error}</p>
                        {diagInfo && <p className="text-[9px] text-zinc-400 font-mono mt-1">{diagInfo}</p>}
                    </div>
                    <div className="flex gap-2">
                        <Button variant="outline" size="sm" onClick={() => window.location.reload()} className="font-arabic h-9 px-4">
                            إعادة المحاولة
                        </Button>
                    </div>
                </div>
            )}

            {/* ── YouTube Player ───────────────────────────────────────────── */}
            {youtubeId && !error && (
                <div className="w-full h-full relative">
                    {/* الحاوية الخارجية الثبات يمنع React من محاولة حذف نود استبدله يوتيوب بـ iframe */}
                    <div className="w-full h-full pointer-events-none">
                        <div ref={ytContainerRef} className="w-full h-full" />
                    </div>

                    <div
                        className="absolute inset-0 z-20"
                        style={{
                            pointerEvents: isLoading ? "none" : "all",
                            cursor: isPlaying ? "none" : "default"
                        }}
                        onContextMenu={(e) => e.preventDefault()}
                        onDragStart={(e) => e.preventDefault()}
                        onClick={togglePlay}
                        onDoubleClick={toggleFullscreen}
                    />
                </div>
            )}

            {/* ── Google Drive iframe ──────────────────────────────────────── */}
            {isDrive && !isLoading && !error && (
                <>
                    <iframe
                        className="w-full h-full"
                        src={(directVideoUrl || "").replace("/view", "/preview")}
                        allow="autoplay"
                        style={{ pointerEvents: "none" }}
                    />
                    <div
                        className="absolute inset-0 z-20"
                        style={{ pointerEvents: "all" }}
                        onContextMenu={(e) => e.preventDefault()}
                        onDragStart={(e) => e.preventDefault()}
                        onClick={togglePlay}
                        onDoubleClick={toggleFullscreen}
                    />
                </>
            )}

            {/* ── Bunny Stream Iframe ───────────────────────────────────────── */}
            {videoType === "stream" && !isLoading && !error && (
                <div className="relative w-full h-full">
                    {!isBlocked ? (
                        <iframe
                            src={directVideoUrl || ""}
                            loading="lazy"
                            className="w-full h-full border-none"
                            allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture; fullscreen;"
                            sandbox="allow-forms allow-scripts allow-same-origin allow-presentation"
                            allowFullScreen
                        />
                    ) : (
                        <div className="w-full h-full bg-black flex items-center justify-center">
                            <ShieldAlert className="h-12 w-12 text-destructive animate-pulse" />
                        </div>
                    )}
                </div>
            )}

            {/* ── Native Direct Video ─────────────────────────────────────────── */}
            {isNativeVideo && !isLoading && !error && (
                <div className="relative w-full h-full">
                    <video
                        ref={videoRef}
                        className={`w-full h-full object-contain transition-all duration-75 ${isBlocked ? "opacity-0 blur-3xl scale-110 pointer-events-none" : "opacity-100"}`}
                        // a video that failed or is being replaced reports 0: keep the last real position
                        onTimeUpdate={(e) => e.currentTarget.readyState > 0 && setCurrentTime(e.currentTarget.currentTime)}
                        onLoadedMetadata={(e) => {
                            const v = e.currentTarget
                            if (resumeRef.current > 0 && resumeRef.current < v.duration) v.currentTime = resumeRef.current
                            setDuration(v.duration)
                            if (reload) v.play().catch(() => {})
                        }}
                        onPlay={() => setIsPlaying(true)}
                        onPause={() => setIsPlaying(false)}
                        onClick={togglePlay}
                        onDoubleClick={toggleFullscreen}
                        onError={(e) => {
                            const video = e.currentTarget;
                            // the secure link lives 15 minutes: on a longer lesson get a new one and carry on from the same second
                            if (Date.now() - tokenAt.current > 10 * 60_000) {
                                resumeRef.current = currentTime;
                                setIsPlaying(false);
                                setReload((n) => n + 1);
                                return;
                            }
                            const hvcSupport = video.canPlayType('video/mp4; codecs="hvc1"');
                            const avcSupport = video.canPlayType('video/mp4; codecs="avc1"');
                            
                            const diag = `C:${video.error?.code || 'X'} | NS:${video.networkState} | RS:${video.readyState} | HEVC:${hvcSupport || 'no'} | H264:${avcSupport || 'no'}`;
                            setDiagInfo(diag);
                            
                            let msg = "فشل في تحميل الفيديو المباشر. يرجى التأكد من اتصالك.";
                            if (video.error) {
                                const code = video.error.code;
                                if (code === 3) msg = "خطأ في معالجة الفيديو (Codec)؛ جهازك لا يدعم هذا التنسيق.";
                                if (code === 4) msg = "الرابط غير صالح أو انتهت صلاحيته.";
                            }
                            setError(msg);
                            setIsLoading(false);
                        }}
                        controlsList="nodownload nofullscreen noremoteplayback"
                        disablePictureInPicture
                        playsInline
                        preload="auto"
                        onContextMenu={(e) => e.preventDefault()}
                    />
                </div>
            )}

            {/* ── In-video question popup ─────────────────────────────────── */}
            {activeQ && !isBlocked && (
                <div className="absolute inset-0 z-[150] bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 font-arabic" dir="rtl" onClick={(e) => e.stopPropagation()}>
                    <div className="w-full max-w-lg bg-background rounded-2xl shadow-2xl p-4 md:p-6 space-y-3 max-h-full overflow-y-auto">
                        <div className="text-[11px] font-bold text-primary">❓ سؤال لازم تحله علشان تكمل الفيديو</div>
                        <p className="font-bold text-sm md:text-base whitespace-pre-wrap">{activeQ.question}</p>
                        <div className="grid gap-2">
                            {activeQ.options.map((o, i) => (
                                <button
                                    key={i}
                                    disabled={qState === "checking" || qState === "right"}
                                    onClick={() => {
                                        setPicked(i)
                                        if (qState === "wrong") setQState("idle")
                                    }}
                                    className={`text-right text-sm rounded-xl border-2 px-3 py-2 transition ${picked === i ? (qState === "right" ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950" : qState === "wrong" ? "border-red-500 bg-red-50 dark:bg-red-950" : "border-primary bg-primary/10") : "border-border hover:border-primary/50"}`}
                                >
                                    {o}
                                </button>
                            ))}
                        </div>
                        {qState === "wrong" && <p className="text-xs font-bold text-red-600">إجابة غلط، فكّر تاني واختار إجابة تانية</p>}
                        {qState === "right" && <p className="text-xs font-bold text-emerald-600">✅ إجابة صح! الفيديو هيكمل</p>}
                        <div className="flex gap-2">
                            <Button onClick={submitAnswer} disabled={picked === null || qState === "checking" || qState === "right" || qState === "wrong"} className="flex-1">
                                {qState === "checking" ? <Loader2 className="h-4 w-4 animate-spin" /> : "تأكيد الإجابة"}
                            </Button>
                            <Button
                                variant="outline"
                                onClick={() => {
                                    const back = Math.max(0, activeQ.time - 30)
                                    activeQRef.current = null
                                    setActiveQ(null)
                                    seekRaw(back)
                                }}
                            >
                                ارجع 30 ثانية
                            </Button>
                        </div>
                    </div>
                </div>
            )}

            {/* ══════════════════════════════════════════════════════════════
             *  Anti-Capture Blocking Overlay (يعمل على جميع أنواع الفيديو)
             * ══════════════════════════════════════════════════════════════ */}
            <AnimatePresence>
                {isBlocked && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="absolute inset-0 z-[200] bg-black/90 backdrop-blur-2xl flex flex-col items-center justify-center p-6 text-center"
                        style={{ pointerEvents: "all" }}
                        onContextMenu={(e) => e.preventDefault()}
                    >
                        <div className="bg-destructive/10 text-destructive h-20 w-20 rounded-full flex items-center justify-center mb-4 border border-destructive/20 animate-pulse">
                            <ShieldAlert className="h-10 w-10" />
                        </div>
                        <h3 className="text-xl font-bold text-white mb-2 font-arabic">محتوى محمي آمن</h3>
                        <p className="max-w-md text-sm text-zinc-300 font-arabic leading-relaxed">{blockReason}</p>
                        <Button
                            variant="outline"
                            className="mt-6 border-white/20 text-white hover:bg-white/10 font-arabic"
                            onClick={() => setIsBlocked(false)}
                        >
                            فهمت ذلك، العودة للدرس
                        </Button>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* ══════════════════════════════════════════════════════════════
             *  Custom Controls Overlay
             *  (تظهر فوق الـ Protective Overlay لذا z-index أعلى)
             * ══════════════════════════════════════════════════════════════ */}
            {!isLoading && !error && (
                <AnimatePresence>
                    {showControls && !isBlocked && (
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className={`absolute inset-0 z-30 ${videoType === "stream" ? "pointer-events-none" : "bg-gradient-to-t from-black/80 via-transparent to-black/20 flex flex-col justify-end p-4 gap-2"}`}
                            style={videoType !== "stream" ? { pointerEvents: "none" } : undefined}
                        >
                            {videoType === "stream" ? (
                                // مشغل Bunny: نعرض فقط زر ملء الشاشة الآمن في الركن
                                <div className="absolute bottom-2 right-2 flex items-center justify-end p-2 pointer-events-none">
                                    <Button 
                                        variant="ghost" 
                                        size="icon" 
                                        className="text-white/60 hover:text-white hover:bg-white/10 h-10 w-10 transition-colors pointer-events-auto" 
                                        onClick={toggleFullscreen} 
                                        title="ملء الشاشة الآمن"
                                    >
                                        {isFullscreen ? <Minimize className="h-5 w-5" /> : <Maximize className="h-5 w-5" />}
                                    </Button>
                                </div>
                            ) : (
                                // المشغلات الأخرى: نعرض كامل واجهة التحكم
                                <>
                                    {/* Center Play Button */}
                                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                                        {!isPlaying && (
                                            <motion.div
                                                initial={{ scale: 0.8, opacity: 0 }}
                                                animate={{ scale: 1, opacity: 1 }}
                                                className="h-16 w-16 bg-primary/30 backdrop-blur-md rounded-full flex items-center justify-center border border-white/30"
                                            >
                                                <Play className="h-8 w-8 text-white fill-white ml-1" />
                                            </motion.div>
                                        )}
                                    </div>

                                    {/* Progress Bar */}
                                    <div className="w-full" style={{ pointerEvents: "all" }}>
                                        <Slider
                                            value={[currentTime]}
                                            max={duration || 100}
                                            step={0.1}
                                            onValueChange={handleSeek}
                                            className="cursor-pointer"
                                        />
                                    </div>

                                    {/* Bottom Controls */}
                                    <div className="flex items-center justify-between gap-4" style={{ pointerEvents: "all" }}>
                                        <div className="flex items-center gap-2">
                                            <Button variant="ghost" size="icon" className="text-white hover:bg-white/20" onClick={togglePlay}>
                                                {isPlaying
                                                    ? <Pause className="h-5 w-5 fill-current" />
                                                    : <Play className="h-5 w-5 fill-current ml-0.5" />}
                                            </Button>
                                            <Button variant="ghost" size="icon" className="text-white hover:bg-white/20 h-8 w-8" onClick={() => skip(-10)}>
                                                <RotateCcw className="h-4 w-4" />
                                            </Button>
                                            <Button variant="ghost" size="icon" className="text-white hover:bg-white/20 h-8 w-8" onClick={() => skip(10)}>
                                                <RotateCw className="h-4 w-4" />
                                            </Button>
                                            <div className="flex items-center group/volume ml-2">
                                                <Button variant="ghost" size="icon" className="text-white hover:bg-white/20 h-8 w-8" onClick={toggleMute}>
                                                    {isMuted || volume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                                                </Button>
                                                <div className="w-0 group-hover/volume:w-20 transition-all duration-300 overflow-hidden ml-1">
                                                    <Slider
                                                        value={[isMuted ? 0 : volume]}
                                                        max={1}
                                                        step={0.01}
                                                        onValueChange={handleVolumeChange}
                                                        className="w-20"
                                                    />
                                                </div>
                                            </div>
                                            <span className="text-[10px] text-white/80 font-mono hidden sm:inline-block">
                                                {formatTime(currentTime)} / {formatTime(duration)}
                                            </span>
                                        </div>

                                        <div className="flex items-center gap-2">
                                            <DropdownMenu>
                                                <DropdownMenuTrigger asChild>
                                                    <Button variant="ghost" size="sm" className="text-white hover:bg-white/20 h-8 gap-1 px-2">
                                                        <Settings className="h-4 w-4" />
                                                        <span className="text-xs">{playbackRate}x</span>
                                                    </Button>
                                                </DropdownMenuTrigger>
                                                <DropdownMenuContent align="end" className="bg-zinc-900 border-white/10 text-white">
                                                    {[0.5, 0.75, 1, 1.25, 1.5, 2].map((rate) => (
                                                        <DropdownMenuItem
                                                            key={rate}
                                                            onClick={() => handlePlaybackRateChange(rate)}
                                                            className={`hover:bg-white/10 ${playbackRate === rate ? "bg-primary/20 text-primary" : ""}`}
                                                        >
                                                            {rate}x
                                                        </DropdownMenuItem>
                                                    ))}
                                                </DropdownMenuContent>
                                            </DropdownMenu>

                                            <Button variant="ghost" size="icon" className="text-white hover:bg-white/20 h-10 w-10" onClick={toggleFullscreen}>
                                                {isFullscreen ? <Minimize className="h-5 w-5" /> : <Maximize className="h-5 w-5" />}
                                            </Button>
                                        </div>
                                    </div>
                                </>
                            )}
                        </motion.div>
                    )}
                </AnimatePresence>
            )}

            {/* ══════════════════════════════════════════════════════════════
             *  Watermark – متحرك + ثابت (z-index 100 فوق كل شيء عدا الـ blocking overlay)
             * ══════════════════════════════════════════════════════════════ */}
            {!isLoading && !error && (
                <>
                    {/* Watermark متحرك بطيء جداً في الاتجاهات الأربعة */}
                    <motion.div
                        initial={{ left: "10%", top: "10%" }}
                        animate={{
                            left: ["10%", "85%", "85%", "10%", "10%"],
                            top: ["10%", "10%", "85%", "85%", "10%"],
                        }}
                        transition={{
                            duration: 120, // أبطأ قليلاً لتقليل التشتيت مع الحفاظ على الحماية
                            repeat: Infinity,
                            ease: "linear"
                        }}
                        style={{ position: 'absolute' }}
                        className="pointer-events-none z-[100] select-none"
                    >
                        <div className="bg-black/40 backdrop-blur-[2px] px-3.5 py-1.5 rounded-lg border border-white/20 flex flex-col items-center shadow-2xl">
                            <span className="text-[12px] md:text-sm font-black text-white/80 tracking-wider drop-shadow-[0_2px_2px_rgba(0,0,0,0.8)] select-none font-mono">
                                كود الطالب: {studentId}
                            </span>
                            <span className="text-[10px] text-white/60 select-none font-medium">
                                {userEmail}
                            </span>
                        </div>
                    </motion.div>

                    {/* Watermark ثابت خافت جداً في الخلفية */}
                    <div className="absolute inset-0 pointer-events-none z-[90] select-none overflow-hidden opacity-[0.08]">
                        <div className="absolute top-[15%] left-[10%] -rotate-12 text-white/40 font-bold text-lg md:text-xl whitespace-nowrap">
                            أكاديمية المنارة • {studentId}
                        </div>
                        <div className="absolute bottom-[15%] right-[10%] -rotate-12 text-white/40 font-bold text-lg md:text-xl whitespace-nowrap">
                            {userEmail}
                        </div>
                    </div>
                </>
            )}
        </div>
    )
}
