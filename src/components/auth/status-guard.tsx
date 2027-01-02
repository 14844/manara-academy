"use client"

import { useState, useEffect } from "react"
import { useRouter, usePathname } from "next/navigation"
import { auth, db } from "@/lib/firebase/config"
import { onAuthStateChanged } from "firebase/auth"
import { doc, getDoc } from "firebase/firestore"
import { GraduationCap } from "lucide-react"
import { Button } from "@/components/ui/button"
import { getHomeRouteForRole, isBackofficeRole } from "@/lib/permissions"
import { isStopped } from "@/lib/account-status"

/** `?next=/labs/...` set when a visitor was sent to login from a lab. Only internal /labs paths are honoured. */
export function getLabsNext(): string | null {
    if (typeof window === "undefined") return null
    const next = new URLSearchParams(window.location.search).get("next")
    return next && /^\/labs(\/[A-Za-z0-9_-]+)*\/?$/.test(next) ? next : null
}

const PUBLIC_PATHS = [
    "/", "/login", "/signup", "/forgot-password", "/reset-password", "/about", "/faq", "/terms", "/teacher-agreement", "/privacy", "/refund", "/students",
]

/** Pages a signed-out visitor may open. Everything else needs an account. */
function isPublicPath(path: string): boolean {
    return PUBLIC_PATHS.includes(path) || path.startsWith("/courses") || path.startsWith("/help")
        // Labs: visitors get a 2-minute trial, then LabGuestGate asks them to log in / sign up in place.
        || path.startsWith("/labs")
}

/**
 * Pages that hold nothing private, so they show at once while the account check runs behind them.
 * The check itself is unchanged (blocked / pending / second-device accounts are still sent away).
 * A lab itself still waits: instructors are not allowed in it.
 */
function showsInstantly(path: string): boolean {
    return path.startsWith("/report") || (isPublicPath(path) && !path.startsWith("/labs/"))
}

export function StatusGuard({ children }: { children: React.ReactNode }) {
    const router = useRouter()
    const pathname = usePathname()
    const [isLoading, setIsLoading] = useState(true)
    const hold = isLoading && !showsInstantly(pathname || "")

    useEffect(() => {
        const path = pathname || ""

        // Parent report links and the password pages work for anyone, signed in or not
        if (path.startsWith('/report') || path === '/forgot-password' || path === '/reset-password') {
            setIsLoading(false)
            return
        }

        let profileUnsubscribe: (() => void) | undefined;

        const unsubscribe = onAuthStateChanged(auth, async (user) => {
            console.log("StatusGuard: Check for path:", path, "| User UID:", user?.uid)

            if (!user) {
                if (profileUnsubscribe) profileUnsubscribe();
                // If we are on a protected route but auth is missing, we MUST clear any stale session
                const isPublicRoute = isPublicPath(path)

                if (!isPublicRoute) {
                    console.warn("StatusGuard: Protected path detected without auth. Clearing session...")
                    try {
                        await fetch('/api/auth/session', { method: 'DELETE' })
                    } catch (e) {
                        console.error("Failed to clear stale session:", e)
                    }
                    router.push(path.startsWith('/labs') ? `/login?next=${encodeURIComponent(path)}` : "/login")
                    return // Keep loading to prevent content flash
                }
                setIsLoading(false)
                return
            }

            try {
                // Fetch role from public profile
                let role = "student";
                try {
                    const pubSnap = await getDoc(doc(db, "profiles", user.uid));
                    if (pubSnap.exists()) {
                        role = pubSnap.data()?.role || "student";
                    }
                } catch (e) {
                    console.error("StatusGuard: Error fetching public profile:", e);
                }

                // An admin sign-in from before the second step: ask for one fresh login
                if (role === "admin" && (await user.getIdTokenResult()).claims.av !== true) {
                    await fetch('/api/auth/session', { method: 'DELETE' }).catch(() => {})
                    await auth.signOut()
                    window.location.replace("/login?error=admin_step")
                    return
                }

                // Real-time Session & Status Monitoring via profiles_private/{user.uid}
                const { onSnapshot } = await import("firebase/firestore");
                const safetyTimer = setTimeout(() => {
                    setIsLoading(false);
                }, 4000);

                profileUnsubscribe = onSnapshot(doc(db, "profiles_private", user.uid), async (docSnap) => {
                    clearTimeout(safetyTimer);
                    const privateData = docSnap.exists() ? docSnap.data() : null;
                    const status = privateData?.status || "pending";
                    const activeSessionId = privateData?.active_session_id;

                    // Single Session Enforcement (Students only)
                    let loginPending = false;
                    try { loginPending = sessionStorage.getItem('manara_login_pending') === '1'; } catch {}
                    if (role === 'student' && !docSnap.metadata.fromCache && !loginPending) {
                        const localSessionId = localStorage.getItem('manara_active_session_id');
                        if (!localSessionId && activeSessionId) {
                            localStorage.setItem('manara_active_session_id', String(activeSessionId));
                        } else if (activeSessionId && localSessionId) {
                            // Session ids are "<timestamp>_<random>" (server-generated); legacy ids are plain timestamps
                            const profileSessionTime = parseInt(String(activeSessionId), 10) || 0;
                            const localSessionTime = parseInt(String(localSessionId), 10) || 0;

                            // Only conflict if another login created a STRICTLY NEWER session on a different device
                            if (profileSessionTime > localSessionTime && String(activeSessionId) !== String(localSessionId)) {
                                console.warn("StatusGuard: Newer session detected on another device! Logging out...");

                                // Perform logout cleanup
                                try {
                                    await auth.signOut();
                                    await fetch('/api/auth/session', { method: 'DELETE' });
                                } catch (err) {
                                    console.error("Logout error:", err);
                                }

                                localStorage.removeItem('manara_active_session_id');

                                // FORCE hard redirect to login to kill all states
                                window.location.replace("/login?error=session_conflict");
                                return;
                            }
                        }
                    }

                    // Instructors are never allowed in the labs, whatever their account status.
                    if ((role === 'instructor' || role === 'teacher_assistant') && path.startsWith('/labs')) {
                        router.replace(status === 'pending' ? '/pending-approval' : '/instructor');
                        return;
                    }

                    // Handle Status Redirects
                    if (status === 'pending' && !isBackofficeRole(role)) {
                        // Not-yet-approved accounts may use the virtual labs (and ONLY the labs).
                        const labsNext = getLabsNext()
                        if (path.startsWith('/labs') || path === '/teacher-agreement' || path === '/teacher-agreement/copy') {
                            // allowed (a teacher may read the agreement and his copy before activation)
                        } else if ((path === '/login' || path === '/signup') && labsNext) {
                            router.push(labsNext);
                        } else if (path !== '/pending-approval') {
                            router.push("/pending-approval");
                        }
                    } else if (isStopped(status)) {
                        if (path !== '/restricted-access') {
                            router.push("/restricted-access?reason=account");
                        }
                    } else {
                        if (path === '/pending-approval' || path === '/restricted-access' || path === '/login' || path === '/signup') {
                            const target = getLabsNext() || getHomeRouteForRole(role);
                            router.push(target);
                        }
                    }
                    setIsLoading(false);
                }, (snapError) => {
                    clearTimeout(safetyTimer);
                    console.warn("StatusGuard listener error, continuing:", snapError);
                    setIsLoading(false);
                });
            } catch (error) {
                console.error("StatusGuard: Error setting up profile listener:", error)
                setIsLoading(false)
            }
        })

        return () => {
            unsubscribe()
            if (profileUnsubscribe) profileUnsubscribe()
        }
    }, [router, pathname])

    if (hold) return <OpeningScreen />

    return <>{children}</>
}

/** Quiet splash for private pages. Help appears only when the connection is really slow. */
function OpeningScreen() {
    const [slow, setSlow] = useState(false)
    useEffect(() => {
        const t = setTimeout(() => setSlow(true), 8000)
        return () => clearTimeout(t)
    }, [])

    return (
        <div className="flex min-h-dvh flex-col items-center justify-center gap-5 bg-background p-4 text-center" role="status">
            <GraduationCap className="h-12 w-12 text-primary" aria-hidden />
            <span className="h-1 w-28 overflow-hidden rounded-full bg-muted" aria-hidden>
                <span className="block h-full w-1/2 rounded-full bg-primary motion-safe:animate-pulse" />
            </span>
            <span className="sr-only">الصفحة بتفتح</span>
            {slow && (
                <div className="space-y-3">
                    <p className="text-sm text-muted-foreground">النت بطيء شوية. استنى لحظات أو افتح الصفحة تاني.</p>
                    <Button variant="outline" className="h-11" onClick={() => window.location.reload()}>افتح الصفحة تاني</Button>
                </div>
            )}
        </div>
    )
}
