import { createHash } from "crypto"
import { NextResponse } from "next/server"
import { adminDb } from "@/lib/firebase/admin"
import { getServerAuth, logActor, logRouteFailure } from "@/lib/server-auth"
import { hasPermission } from "@/lib/permissions"
import { checkRateLimitAsync } from "@/lib/rate-limiter"
import { ipFromHeaders, logServerActivity } from "@/lib/server-activity-logger"
import { AGREEMENT, AGREEMENT_VERSION, cleanSignerName } from "@/lib/teacher-agreement"

export const dynamic = "force-dynamic"
const ID = /^[\w-]{1,128}$/
/** One record per teacher per version, written once and never changed. No Firestore rule opens it to browsers. */
const records = () => adminDb.collection("teacher_agreements")

/**
 * GET → { teacher, accepted }                 the signed-in teacher's own state (works before activation)
 * GET ?copy=1[&user=uid] → { record }         the stored copy: the teacher's own, or any teacher's for a platform admin
 */
export async function GET(request: Request) {
    const user = await getServerAuth(request)
    if (!user) return NextResponse.json({ error: "غير مصرح" }, { status: 401 })
    const q = new URL(request.url).searchParams
    if (!q.get("copy")) {
        return NextResponse.json({ teacher: user.role === "instructor", accepted: user.profile?.agreement?.version === AGREEMENT_VERSION })
    }
    const target = q.get("user") || user.uid
    if (!ID.test(target)) return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 })
    const isAdmin = user.role === "admin" && hasPermission(user.role, "users.manage_roles")
    if (target !== user.uid && !isAdmin) return NextResponse.json({ error: "غير مصرح" }, { status: 403 })
    try {
        const rows = (await records().where("user_id", "==", target).get()).docs.map((d) => d.data())
        const last = rows.sort((a, b) => String(b.accepted_at).localeCompare(String(a.accepted_at)))[0]
        if (!last) return NextResponse.json({ error: "مفيش موافقة متسجلة" }, { status: 404 })
        const { ip, user_agent, ...own } = last
        return NextResponse.json({ record: isAdmin ? { ...own, ip, user_agent } : own })
    } catch (error) {
        await logRouteFailure(request, { action: "agreement_read_failed", category: "system", title: "فشل تحميل اتفاقية مدرس", description: "تعذر تحميل نسخة الاتفاقية", error, user })
        return NextResponse.json({ error: "حصل خطأ، جرّب تاني" }, { status: 500 })
    }
}

/** POST { version, name } → the teacher accepts the current text. Time, text and hash all come from the server. */
export async function POST(request: Request) {
    const user = await getServerAuth(request)
    if (!user || user.role !== "instructor") return NextResponse.json({ error: "غير مصرح" }, { status: 403 })
    try {
        if (!(await checkRateLimitAsync(`agreement_${user.uid}`, 10, 60)).success) return NextResponse.json({ error: "طلبات كتير، استنى دقيقة" }, { status: 429 })
        const body = await request.json().catch(() => null)
        // the page was open while the text changed: he must read the new one
        if (body?.version !== AGREEMENT_VERSION) return NextResponse.json({ error: "الاتفاقية اتحدّثت. افتح الصفحة تاني واقرا النسخة الجديدة." }, { status: 409 })
        const name = cleanSignerName(body?.name)
        if (!name) return NextResponse.json({ error: "اكتب اسمك بالكامل زي البطاقة (3 أسماء على الأقل)" }, { status: 400 })

        const accepted_at = new Date().toISOString()
        const record = {
            user_id: user.uid,
            signed_name: name,
            account_name: user.profile?.full_name || "",
            email: user.email || "",
            phone: user.profile?.phone || "",
            version: AGREEMENT_VERSION,
            text: AGREEMENT,
            text_sha256: createHash("sha256").update(JSON.stringify(AGREEMENT)).digest("hex"),
            accepted_at,
            ip: ipFromHeaders(request.headers),
            user_agent: (request.headers.get("user-agent") || "").slice(0, 300),
        }
        const ref = records().doc(`${user.uid}_${AGREEMENT_VERSION}`)
        const priv = adminDb.doc(`profiles_private/${user.uid}`)
        const isNew = await adminDb.runTransaction(async (t) => {
            const old = await t.get(ref)
            const kept = old.exists ? old.data()! : record
            if (!old.exists) t.create(ref, record)
            t.set(priv, { agreement: { version: AGREEMENT_VERSION, accepted_at: kept.accepted_at, name: kept.signed_name } }, { merge: true })
            return !old.exists
        })
        if (isNew) {
            await logServerActivity(
                { action: "teacher_agreement_accepted", category: "auth", title: "مدرس وافق على الاتفاقية", description: `${name} وافق على اتفاقية المدرس (نسخة ${AGREEMENT_VERSION})`, status: "success", ...logActor(user), metadata: { version: AGREEMENT_VERSION } },
                request,
            ).catch(() => {})
        }
        return NextResponse.json({ ok: true })
    } catch (error) {
        await logRouteFailure(request, { action: "agreement_accept_failed", category: "auth", title: "فشل تسجيل موافقة مدرس", description: "تعذر تسجيل الموافقة على الاتفاقية", error, user })
        return NextResponse.json({ error: "الموافقة ما اتسجلتش، جرّب تاني" }, { status: 500 })
    }
}
