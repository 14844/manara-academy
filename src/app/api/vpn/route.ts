import { NextResponse } from "next/server"
import { adminDb } from "@/lib/firebase/admin"
import { getServerAuth, logActor } from "@/lib/server-auth"
import { checkRateLimitAsync } from "@/lib/rate-limiter"
import { logServerActivity } from "@/lib/server-activity-logger"
import { onVpn, studentOnVpn } from "@/lib/vpn"

export const dynamic = "force-dynamic"

/** GET → { vpn }: should this student close a VPN first? Nothing is read from the database unless the connection looks like one. */
export async function GET(request: Request) {
    if (!onVpn(request)) return NextResponse.json({ vpn: false })
    const user = await getServerAuth(request)
    if (!user || !studentOnVpn(request, user)) return NextResponse.json({ vpn: false })
    if ((await checkRateLimitAsync(`vpn_log_${user.uid}`, 1, 24 * 60 * 60)).success) {
        const country = request.headers.get("x-vercel-ip-country") || ""
        await Promise.all([
            adminDb.doc(`profiles_private/${user.uid}`).update({ vpn_seen_at: Date.now() }),
            logServerActivity({ action: "student_vpn_refused", category: "security", title: "طالب فاتح VPN", description: `${user.profile?.full_name || user.email} حاول يدخل بـVPN${country ? ` (ظاهر من ${country})` : ""} واتمنع`, status: "failed", ...logActor(user) }, request),
        ]).catch((e) => console.error("vpn log failed:", e))
    }
    return NextResponse.json({ vpn: true })
}
