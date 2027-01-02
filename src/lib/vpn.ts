/**
 * Students can't use the platform through a VPN. Nothing about them is sent to any outside service; two signs are used:
 *  1. Vercel's own label for the connection, where the project has it (x-vercel-waf-source: vpn / proxy / tor).
 *  2. The device's clock says one country and the connection comes from another (a phone on Cairo time, online from Germany).
 * A connection from Egypt is never judged by the clock: many computers here are set to a wrong time zone.
 * Someone who knows how can hide from both, so this stops ordinary VPN apps, not every possible one.
 */
const GULF = "SA KW BH YE QA IQ"
const HOME: Record<string, string> = {
    "Africa/Cairo": "EG", Egypt: "EG",
    "Asia/Riyadh": GULF, "Asia/Kuwait": GULF, "Asia/Bahrain": GULF, "Asia/Aden": GULF, "Asia/Qatar": GULF, "Asia/Baghdad": GULF,
    "Asia/Dubai": "AE OM", "Asia/Muscat": "AE OM",
    "Africa/Tripoli": "LY", "Africa/Khartoum": "SD", "Asia/Amman": "JO", "Asia/Beirut": "LB", "Asia/Damascus": "SY",
    "Asia/Gaza": "PS IL", "Asia/Hebron": "PS IL", "Asia/Jerusalem": "IL PS",
}

/** Minutes ahead of UTC right now; null when the name is not a time zone. */
function offset(zone: string, now = new Date()): number | null {
    try {
        const at = (timeZone: string) => new Date(now.toLocaleString("en-US", { timeZone })).getTime()
        return Math.round((at(zone) - at("UTC")) / 60000)
    } catch {
        return null
    }
}

export function onVpn(request: Request): boolean {
    const h = request.headers
    const label = (h.get("x-vercel-waf-source") || "").toLowerCase().split(/[\s,;]+/)
    if (label.some((x) => x === "vpn" || x === "proxy" || x === "tor")) return true

    const country = (h.get("x-vercel-ip-country") || "").toUpperCase()
    if (!country || country === "EG") return false
    let zone = ""
    try {
        zone = decodeURIComponent((h.get("cookie") || "").match(/(?:^|;\s*)tz=([^;]+)/)?.[1] || "")
    } catch {}
    // our pages always set it, so a request from abroad without it didn't come from them
    if (!zone) return true
    if (HOME[zone]) return !HOME[zone].split(" ").includes(country)
    const device = offset(zone)
    const line = offset(h.get("x-vercel-ip-timezone") || "")
    return device !== null && line !== null && Math.abs(device - line) > 60
}

export const VPN_ON = { error: "اقفل الـVPN الأول علشان تكمّل.", vpn: true }

/** Only students are stopped, and not one the platform team allowed (their connection is misread). */
export const studentOnVpn = (request: Request, user: { role: string; profile?: any }) => user.role === "student" && !user.profile?.vpn_allowed && onVpn(request)
