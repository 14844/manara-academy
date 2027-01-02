"use client"

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import { usePathname } from "next/navigation"
import { onAuthStateChanged } from "firebase/auth"
import { Loader2, ShieldAlert } from "lucide-react"
import { auth } from "@/lib/firebase/config"
import { Button } from "@/components/ui/button"

// the server compares the device's time zone with where the connection comes from (src/lib/vpn.ts); set before any page asks for data
if (typeof document !== "undefined") {
    try {
        document.cookie = `tz=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}; path=/; max-age=31536000; samesite=lax`
    } catch {}
}

const EVERY = 60_000

/** A student on a VPN sees one clear screen instead of the platform. The support button stays outside it. */
export function VpnGate({ children }: { children: ReactNode }) {
    const [vpn, setVpn] = useState(false)
    const [busy, setBusy] = useState(false)
    const pathname = usePathname()
    // only the newest answer counts: one asked for before the session existed says "no VPN"
    const asked = useRef(0)
    const check = useCallback(async () => {
        if (!auth.currentUser || document.hidden) return
        const n = ++asked.current
        const d = await fetch("/api/vpn", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
        // no answer (the line drops while a VPN switches) changes nothing
        if (d && n === asked.current) setVpn(!!d.vpn)
    }, [])

    useEffect(() => {
        const off = onAuthStateChanged(auth, (u) => (u ? check() : setVpn(false)))
        const now = () => {
            setVpn(true)
            check()
        }
        window.addEventListener("manara:vpn", now)
        const i = setInterval(check, EVERY)
        window.addEventListener("online", check)
        document.addEventListener("visibilitychange", check)
        return () => {
            off()
            window.removeEventListener("manara:vpn", now)
            clearInterval(i)
            window.removeEventListener("online", check)
            document.removeEventListener("visibilitychange", check)
        }
    }, [check])
    useEffect(() => {
        check()
    }, [check, pathname])

    if (!vpn) return <>{children}</>
    return (
        <div className="flex min-h-dvh items-center justify-center p-6 text-center" role="status" dir="rtl">
            <div className="max-w-md space-y-4 rounded-3xl bg-card p-8 shadow-xl">
                <ShieldAlert className="mx-auto h-12 w-12 text-amber-600" aria-hidden />
                <h1 className="text-2xl font-black">اقفل الـVPN علشان تكمّل</h1>
                <p className="leading-relaxed text-muted-foreground">المنصة مش بتفتح للطلاب والـVPN شغال. اقفله ودوس على الزرار.</p>
                <Button
                    className="h-12 w-full font-bold"
                    disabled={busy}
                    onClick={async () => {
                        setBusy(true)
                        await check()
                        setBusy(false)
                    }}
                >
                    {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : "قفلته، افتح المنصة"}
                </Button>
                <p className="text-sm text-muted-foreground">مش فاتح VPN؟ خلّي الوقت في إعدادات جهازك تلقائي، ولو فضلت المشكلة كلم الدعم من الزرار اللي تحت.</p>
            </div>
        </div>
    )
}
