import { createHash, randomBytes } from "crypto"
import { NextResponse } from "next/server"
import { adminDb } from "@/lib/firebase/admin"
import { getServerAuth, logActor, logRouteFailure } from "@/lib/server-auth"
import { hasPermission } from "@/lib/permissions"
import { checkRateLimitAsync } from "@/lib/rate-limiter"
import { ipFromHeaders, logServerActivity } from "@/lib/server-activity-logger"
import { AGREEMENT, AGREEMENT_VERSION, PLATFORM, ageOn, checkIdentity, cleanSignerName, type AgreementRecord } from "@/lib/teacher-agreement"

export const dynamic = "force-dynamic"
const ID = /^[\w-]{1,128}$/
/** The full id number is for the platform admin only; the teacher's own copy shows its last 4 characters. */
const mask = (n: string) => "*".repeat(Math.max(0, n.length - 4)) + n.slice(-4)
/** One record per teacher per version, written once and never changed. No Firestore rule opens it to browsers. */
const records = () => adminDb.collection("teacher_agreements")

/**
 * GET → { teacher, accepted }                 the signed-in teacher's own state (works before activation)
 * GET ?copy=1[&user=uid] → { record, warnings }   the stored copy: the teacher's own, or any teacher's for a platform admin
 * GET ?pdf=1[&user=uid]  → the same copy as a PDF contract
 * Every time an admin opens or downloads a teacher's copy it is written in the platform log.
 */
export async function GET(request: Request) {
    const user = await getServerAuth(request)
    if (!user) return NextResponse.json({ error: "غير مصرح" }, { status: 401 })
    const q = new URL(request.url).searchParams
    const pdf = !!q.get("pdf")
    if (!q.get("copy") && !pdf) {
        return NextResponse.json({ teacher: user.role === "instructor", accepted: user.profile?.agreement?.version === AGREEMENT_VERSION })
    }
    const target = q.get("user") || user.uid
    if (!ID.test(target)) return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 })
    const isAdmin = user.role === "admin" && hasPermission(user.role, "users.manage_roles")
    if (target !== user.uid && !isAdmin) return NextResponse.json({ error: "غير مصرح" }, { status: 403 })
    try {
        if (!(await checkRateLimitAsync(`agreement_copy_${user.uid}`, 60, 60)).success) return NextResponse.json({ error: "طلبات كتير، استنى دقيقة" }, { status: 429 })
        const rows = (await records().where("user_id", "==", target).get()).docs.map((d) => d.data())
        const last = rows.sort((a, b) => String(b.accepted_at).localeCompare(String(a.accepted_at)))[0]
        if (!last) return NextResponse.json({ error: "مفيش موافقة متسجلة" }, { status: 404 })
        const record = { ...last } as AgreementRecord
        const warnings: string[] = []
        if (isAdmin) {
            if (record.identity) {
                if (ageOn(record.identity.birth_date, new Date(record.accepted_at)) < 21) warnings.push("سنه أقل من 21 سنة وقت الموافقة. اطلب منه ما يثبت إنه يقدر يتعاقد.")
                const same = await records().where("identity.number", "==", record.identity.number).get()
                if (same.docs.some((d) => d.data().user_id !== target)) warnings.push("رقم إثبات الشخصية ده متسجل في حساب مدرس تاني. راجع البطاقة قبل التفعيل.")
            } else warnings.push("دي موافقة على نسخة قديمة من غير بيانات البطاقة. هيتطلب منه يوافق على النسخة الجديدة.")
            await logServerActivity(
                { action: pdf ? "teacher_agreement_downloaded" : "teacher_agreement_viewed", category: "admin_action", title: pdf ? "تنزيل عقد مدرس" : "فتح عقد مدرس", description: `${pdf ? "نزّل" : "فتح"} عقد المدرس ${record.signed_name}`, status: "success", ...logActor(user), target_user_id: target, target_user_name: record.signed_name },
                request,
            ).catch(() => {})
        } else {
            delete record.ip
            delete record.user_agent
            if (record.identity) record.identity = { ...record.identity, number: mask(record.identity.number) }
        }
        if (!pdf) return NextResponse.json({ record, warnings }, { headers: { "Cache-Control": "no-store" } })
        const { agreementPdf } = await import("@/lib/agreement-pdf")
        const file = await agreementPdf(record)
        const fileName = `عقد-${record.signed_name.replace(/\s+/g, "-")}.pdf`
        return new NextResponse(new Uint8Array(file), {
            headers: {
                "Content-Type": "application/pdf",
                "Content-Disposition": `attachment; filename="contract.pdf"; filename*=UTF-8''${encodeURIComponent(fileName).replace(/'/g, "%27")}`,
                "Cache-Control": "no-store",
            },
        })
    } catch (error) {
        await logRouteFailure(request, { action: "agreement_read_failed", category: "system", title: "فشل تحميل اتفاقية مدرس", description: "تعذر تحميل نسخة الاتفاقية", error, user })
        return NextResponse.json({ error: "حصل خطأ، جرّب تاني" }, { status: 500 })
    }
}

/** POST { version, name, identity } → the teacher accepts the current text. Time, text and hash all come from the server. */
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
        const identity = checkIdentity(body?.identity)
        if (typeof identity === "string") return NextResponse.json({ error: identity }, { status: 400 })

        const accepted_at = new Date().toISOString()
        const record = {
            user_id: user.uid,
            contract_no: `MNR-${accepted_at.slice(0, 4)}-${randomBytes(4).toString("hex").toUpperCase()}`,
            signed_name: name,
            identity,
            platform: PLATFORM,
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
