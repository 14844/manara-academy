import { NextResponse } from "next/server"
import { checkRateLimitAsync, getClientIp } from "@/lib/rate-limiter"
import { categoryLabel, parseIntake } from "@/lib/ticket-categories"
import { isStopped } from "@/lib/account-status"
import { appendChat, chatKey, chats, createTicket, publicChat, tickets } from "@/lib/support-tickets"

/**
 * Support chatbot.
 *   widget -> POST /api/ai/support -> n8n webhook (AI Agent + Gemini, memory by session, courses tool) -> reply
 * The n8n URL + shared secret live in server env only (N8N_CHAT_WEBHOOK_URL, N8N_CHAT_SECRET);
 * the Gemini key lives in n8n only. If n8n is not configured, down, slow, or over its quota,
 * we answer from the built-in KNOWLEDGE_BASE below (the old canned replies) — the user never sees an error.
 */

const N8N_TIMEOUT_MS = 25_000
/** While a ticket waits for a support member, the AI reassures the customer at most once per this window. */
const REASSURE_EVERY_MS = 90_000

const KNOWLEDGE_BASE = [
    {
        keywords: ["نسيت", "كلمة المرور", "كلمة السر", "الباسورد", "باسورد"],
        answer: `🔑 **نسيت كلمة المرور؟**
1. من صفحة تسجيل الدخول اضغط **"نسيت كلمة المرور؟"**.
2. اكتب إيميلك، وهيوصلك لينك تختار منه كلمة مرور جديدة. لو مش لاقيه بص في الرسايل المزعجة (Spam).
* لو إنت عضو في تيم مدرس، اطلب كلمة مرور جديدة من المدرس.`
    },
    {
        keywords: ["تسجيل", "انشاء حساب", "حساب جديد", "سجل", "انضمام", "عمل اكونت"],
        answer: `✨ **طريقة إنشاء حساب جديد في أكاديمية المنارة:**
1. اضغط على زر **"إنشاء حساب"** من أعلى الصفحة الرئيسية.
2. اختر نوع الحساب: **حساب طالب** أو **حساب معلم**.
3. املأ البيانات الأساسية (الاسم، البريد الإلكتروني، رقم الهاتف، والمرحلة الدراسية للطلاب).
4. بعد التسجيل تقدر تدخل **المعامل الافتراضية** على طول، وباقي المنصة بيتفعّل بعد مراجعة الإدارة لحسابك.`
    },
    {
        keywords: ["دفع", "فودافون كاش", "شحن", "محفظة", "رصيد", "طرق الدفع", "فلوس", "انستا باي", "فوري"],
        answer: `💳 **طرق الدفع وشحن المحفظة المتاحة:**
* **فودافون كاش / إنستاباي:** عبر التحويل لرقم المنصة ورفع صورة الإيصال من صفحة المحفظة ليتم تأكيده من الإدارة.
* **رصيد المحفظة المباشر:** يمكنك شحن محفظتك بداخل المنصة والشراء منها بضغطة زر واحدة.
* **كوبونات الخصم:** إذا كان لديك كود خصم من معلمك، اكتبه في خانة الكوبون عند الشراء للاستفادة من الخصم الفوري.`
    },
    {
        keywords: ["استرجاع", "استرداد", "رجع", "سياسة الاسترجاع", "الغاء الكورس"],
        answer: `🔄 **استرداد الأموال:**
* لأي طلب استرداد تواصل مع **الدعم الفني عبر واتساب** وهيتم مراجعة طلبك.
* تقدر تقرأ السياسة كاملة في صفحة **سياسة الاسترجاع** أسفل الموقع.`
    },
    {
        keywords: ["مختبر", "مختبرات", "معمل", "معامل", "كيمياء", "فيزياء", "تفاعل", "دوائر", "فضاء", "كواكب"],
        answer: `🧪 **المعامل الافتراضية ثلاثية الأبعاد بأكاديمية المنارة:**
* **الفيزياء:** الدوائر الكهربائية وقانون أوم.
* **الكيمياء:** التفاعلات الكيميائية وموازنة المعادلات وبناء الجزيئات.
* **الرياضيات:** رسم الدوال والتحويلات والتفاضل.
* **الفضاء:** المجموعة الشمسية والكواكب.
* المعامل مجانية للطلاب — ادخل من قسم **"المختبرات الافتراضية"** في القائمة العلوية!`
    },
    {
        keywords: ["تقرير", "ولي الامر", "تقارير", "درجات", "متابعة", "رابط التقرير"],
        answer: `📊 **تقارير أولياء الأمور:**
* كل طالب له صفحة متابعة ثابتة مع مدرسه، فيها درجاته وتقدمه والواجبات اللي لسه ما سلّمهاش، وبتتحدّث لوحدها.
* المدرس بيبعت الرابط لولي الأمر على واتساب، وبيفتح من أي موبايل من غير تسجيل دخول.`
    },
    {
        keywords: ["مدرس", "معلم", "نسبة", "عمولة", "ارباح", "سحب", "باقة", "باقات", "اشتراك"],
        answer: `👨‍🏫 **باقات المدرسين وعمولة المنصة:**
* **البداية (مجاناً):** عمولة 15%.
* **المحترف (499 ج/شهر):** عمولة 10% + كوبونات خصم + ظهور مميز + تيم لحد 5 أعضاء.
* **النخبة (1499 ج/شهر):** عمولة 5% + كل مميزات المحترف + رسالة أسبوعية جاهزة لولي الأمر + تيم لحد 14 عضو.
* المدرس يطلب سحب أرباحه من لوحة تحكم المعلم (قسم المسحوبات).`
    },
    {
        keywords: ["شهادة", "شهادات", "اتمام", "تخرج"],
        answer: `🎓 **الشهادات:**
* المنصة مش بتصدر شهادات إتمام حالياً. درجاتك وتقدمك في كل كورس بيفضلوا ظاهرين في حسابك.`
    }
]

/** Facts the n8n agent's own prompt gets wrong or doesn't know: sent along with the question that touches them. */
const FACTS: { match: RegExp; fact: string }[] = [
    { match: /شهاد(?![ةه]\s+(?:ال)?(?:[اإ]عداد|ثانو|ابتدا|[أا]زهر))/, fact: "المنصة مش بتصدر شهادات إتمام للكورسات حالياً. لو العميل بيسأل عن شهادة من المنصة قوله كده بوضوح ومتوعدوش بيها، ووضّح إن درجاته وتقدمه بيفضلوا ظاهرين في حسابه." },
    { match: /نسيت|باسور?د|باس ?ورد|كلم[ةه] (المرور|السر)|password/i, fact: "لو العميل ناسي كلمة المرور: من صفحة تسجيل الدخول يضغط (نسيت كلمة المرور؟) ويكتب إيميله، وهيوصله لينك يختار منه كلمة جديدة (يبص في Spam). عضو تيم المدرس يطلبها من المدرس." },
]

function withFacts(message: string): string {
    const facts = FACTS.filter((f) => f.match.test(message)).map((f) => f.fact)
    return facts.length ? `[معلومة مؤكدة من النظام، التزم بيها ومتذكرش إنها من النظام: ${facts.join(" ")}]\n\nرسالة العميل: ${message}` : message
}

function cannedReply(message: string): { reply: string; matched: boolean } {
    // "الشهادة الإعدادية" is a school year, not a certificate
    const lowerMsg = message.toLowerCase().replace(/(ال)?شهاد[ةه]\s+(?=(ال)?([اإ]عداد|ثانو|ابتدا|[أا]زهر))/g, "")
    const matched = KNOWLEDGE_BASE.find(k => k.keywords.some(kw => lowerMsg.includes(kw.toLowerCase())))
    if (matched) return { reply: matched.answer, matched: true }
    if (["سلام", "مرحبا", "اهلا", "صباح", "مساء", "ازيك", "hi", "hello"].some(w => lowerMsg.includes(w))) {
        return {
            matched: false,
            reply: `أهلاً وسهلاً بك في أكاديمية المنارة التعليمية! 🌟\n\nأنا **آلي المنصة الذكي**، جاهز لمساعدتك في أي استفسار حول:\n• الكورسات والمحاضرات 📚\n• شحن الرصيد وطرق الدفع 💳\n• المختبرات الافتراضية 🧪\n• متابعة أولياء الأمور 📊\n\nتفضل بطرح سؤالك مباشرة!`,
        }
    }
    return {
        matched: false,
        reply: `شكراً لتواصلك مع آلي منصة المنارة! 🤖\n\nيمكنك استكشاف أقسام المنصة كالتالي:\n• **الكورسات:** تصفح قسم الكورسات للتسجيل في أحدث الشروحات.\n• **المختبرات:** قسم المختبرات الافتراضية يوفر تجارب تفاعلية في الكيمياء والفيزياء والرياضيات والفضاء.\n• **الدعم البشري:** لو عندك استفسار عن حسابك أو مشكلة تقنية، اضغط **"واتساب الدعم الفني"** وفريق الدعم هيرد عليك.`,
    }
}

// Scripts the bot should never output (seen in practice: Gemini mixing Thai letters into "الكورس").
const FOREIGN_SCRIPT = /[Ѐ-ӿ֐-׿ऀ-෿฀-໿぀-ヿ㐀-鿿가-힯]/
const FOREIGN_SCRIPT_G = new RegExp(FOREIGN_SCRIPT.source, "g")

/** Repair glitched model output: garbled link labels get a clean label, stray foreign letters are dropped. */
function cleanAiReply(reply: string): string {
    return reply
        .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_all, label: string, url: string) => {
            if (!FOREIGN_SCRIPT.test(label)) return `[${label}](${url})`
            return `[${/[؀-ۿ]/.test(label) ? "رابط الكورس" : "Course link"}](${url})`
        })
        .replace(FOREIGN_SCRIPT_G, "")
}

/** The agent appends this marker (or returns escalate: true) when it can't solve the problem → open a ticket. */
const ESCALATE_MARK = /\[\[\s*ESCALATE\s*\]\]/gi

/** Ask the n8n AI agent. Returns null on any failure (not configured, down, timeout, quota, bad response). */
async function askN8n(payload: Record<string, unknown>): Promise<{ reply: string; escalate: boolean } | null> {
    const url = process.env.N8N_CHAT_WEBHOOK_URL
    const secret = process.env.N8N_CHAT_SECRET
    if (!url || !secret) return null

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), N8N_TIMEOUT_MS)
    try {
        const res = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-manara-bot-key": secret },
            body: JSON.stringify(payload),
            signal: controller.signal,
            cache: "no-store",
        })
        if (!res.ok) {
            console.warn("n8n chat: HTTP", res.status)
            return null
        }
        const data: any = await res.json().catch(() => null)
        const item = Array.isArray(data) ? data[0] : data
        const reply = item?.reply ?? item?.output ?? item?.text
        if (typeof reply !== "string" || !reply.trim()) return null
        const escalate = item?.escalate === true || ESCALATE_MARK.test(reply)
        ESCALATE_MARK.lastIndex = 0
        return { reply: cleanAiReply(reply.replace(ESCALATE_MARK, "").trim()).slice(0, 4000), escalate }
    } catch (e: any) {
        console.warn("n8n chat failed:", e?.name === "AbortError" ? "timeout" : e?.message)
        return null
    } finally {
        clearTimeout(timer)
    }
}

export async function POST(request: Request) {
    const ip = getClientIp(request);
    if (!(await checkRateLimitAsync(`ai_${ip}`, 20, 60)).success) {
        return NextResponse.json({ reply: "لقد أرسلت عدة رسائل بسرعة. يرجى الانتظار دقيقة والمحاولة مجدداً.", source: "limit" }, { status: 429 });
    }

    try {
        // Size caps: reject oversized bodies, keep only a bounded plain-text message
        const contentLength = Number(request.headers.get("content-length") || 0)
        if (contentLength > 8 * 1024) {
            return NextResponse.json({ reply: "الرسالة طويلة جداً." }, { status: 413 })
        }
        const raw = await request.text()
        if (raw.length > 8 * 1024) {
            return NextResponse.json({ reply: "الرسالة طويلة جداً." }, { status: 413 })
        }
        let body: any = {}
        try { body = JSON.parse(raw) } catch { body = {} }
        const message: string = (typeof body?.message === "string" ? body.message : "")
            .replace(/[<>]/g, "")
            .trim()
            .slice(0, 500)
        const rawSession = typeof body?.session_id === "string" ? body.session_id : ""
        const sessionId = /^[A-Za-z0-9_-]{8,64}$/.test(rawSession) ? rawSession : null

        if (!message) {
            return NextResponse.json({ reply: "مرحباً بك! كيف يمكنني مساعدتك في أكاديمية المنارة اليوم؟ 😊" })
        }

        const { getSupportAuth } = await import("@/lib/server-auth")
        const user = await getSupportAuth(request).catch(() => null)
        const stopped = isStopped(user?.status)
        const userName = user?.profile?.full_name || user?.email || "زائر للمنصة"

        const intake = parseIntake(body?.intake, user?.role || null)
        const memKey = sessionId ? chatKey(user?.uid, sessionId) : null

        // Escalated / finished chats: the bot's role is over.
        if (memKey) {
            const cur = (await chats().doc(memKey).get()).data()
            if (cur?.state === "closed") {
                return NextResponse.json({ mode: "closed", chat: publicChat(cur) })
            }
            if (cur?.state === "ticket") {
                let next = await appendChat(memKey, [{ role: "user", text: message, by_name: cur.intake?.name }])
                if (cur.ticket_id) await tickets().doc(cur.ticket_id).update({ last_customer_at: Date.now(), updated_at: Date.now() }).catch(() => {})
                // Nobody took the ticket yet → the AI reassures the customer (never tries to solve, never re-escalates).
                // Once a support member has it, the AI stays completely silent.
                const lastBot = [...(cur.messages || [])].reverse().find((m: any) => m.role === "assistant")
                if (!cur.agent_name && (!lastBot || Date.now() - lastBot.at > REASSURE_EVERY_MS)) {
                    const first = String(cur.intake?.name || "").split(" ")[0]
                    const withWho = cur.teacher_name ? `مستر ${cur.teacher_name} (دعم المنصة حوّلها له لأنها تخص الكورس بتاعه، وإحنا متابعين)` : "فريق دعم المنصة"
                    const ai = await askN8n({
                        message: `[تعليمات من النظام: شكوى العميل رقم #${cur.ticket_number} مع ${withWho} ولسه محدش رد عليه. رد برسالة قصيرة (سطرين بالكتير) بالعامية المصرية تطمّنه باسمه "${first}" إن شكوته متسجلة وإن حد من الفريق هيرد عليه هنا في نفس المحادثة في أقرب وقت. متحاولش تحل المشكلة ومتطلبش منه بيانات ومتكتبش [[ESCALATE]].]\n\nرسالة العميل: ${message}`,
                        session_id: memKey,
                        user: { first_name: first || null, role: user?.role || "guest", complaint_category: cur.intake ? categoryLabel(cur.intake.category) : null },
                    }).catch(() => null)
                    const text =
                        ai?.reply ||
                        `${first ? `${first}، ` : ""}متقلقش 🙏 شكوتك رقم #${cur.ticket_number} ${cur.teacher_name ? `عند مستر ${cur.teacher_name}، وإحنا في دعم المنصة متابعينها معاك` : "متسجلة عند فريق دعم المنصة"}، وهيرد عليك هنا في نفس المحادثة في أقرب وقت.`
                    next = await appendChat(memKey, [{ role: "assistant", text: text.slice(0, 600) }])
                }
                return NextResponse.json({ mode: "ticket", chat: publicChat(next) })
            }
        }

        // AI path — protect the free Gemini quota with an extra daily cap per user/IP.
        let reply: string | null = null
        let escalate = false
        let source: "ai" | "fallback" = "fallback"
        const daily = await checkRateLimitAsync(`ai_day_${user?.uid || ip}`, 150, 24 * 60 * 60)
        if (stopped) {
            // the bot can't judge a stopped account: straight to a person
            reply = "حسابك موقوف من إدارة المنصة، والقرار ده بيراجعه فريق الدعم مش الآلي. سجّلت رسالتك عندهم، وهيردوا عليك هنا في نفس المحادثة."
            escalate = true
        } else if (daily.success && sessionId) {
            const ai = await askN8n({
                message: withFacts(message),
                // Memory key: scoped to the account when logged in so sessions can't be mixed up
                session_id: memKey,
                user: {
                    first_name: (intake?.name || String(user?.profile?.full_name || "")).split(" ")[0] || null,
                    role: user?.role || "guest",
                    complaint_category: intake ? categoryLabel(intake.category) : null,
                },
            })
            if (ai) {
                reply = ai.reply
                escalate = ai.escalate
                source = "ai"
            }
        }

        let matched = false
        if (!reply) {
            const canned = cannedReply(message)
            reply = canned.reply
            matched = canned.matched
        }

        // Transcript + ticket (only once the visitor filled name / phone / category)
        let chat: ReturnType<typeof publicChat> | null = null
        if (memKey && intake) {
            try {
                let saved = await appendChat(
                    memKey,
                    [
                        { role: "user", text: message, by_name: intake.name },
                        { role: "assistant", text: reply.slice(0, 2000) },
                    ],
                    { intake, user_id: user?.uid || null },
                )
                if (escalate) {
                    await createTicket(memKey, { intake, userId: user?.uid || null, userRole: user?.role, reason: "ai", request })
                    saved = (await chats().doc(memKey).get()).data() as any
                }
                chat = publicChat(saved)
            } catch (e) {
                console.warn("support transcript/ticket failed:", e)
            }
        }

        // Log the interaction
        try {
            const { logServerActivity } = await import("@/lib/server-activity-logger")
            await logServerActivity({
                action: "ai_chat_query",
                category: "ai_support",
                title: `محادثة ${source === "ai" ? "ذكاء اصطناعي" : "رد جاهز"}: ${message.slice(0, 45)}${message.length > 45 ? '...' : ''}`,
                description: `سؤال المستخدم "${userName}": "${message}"\n\nرد الآلي: "${reply.slice(0, 150)}..."`,
                status: "info",
                user_id: user?.uid || "guest",
                user_name: userName,
                user_email: user?.email || "",
                user_role: (user?.role as any) || "guest",
                metadata: {
                    user_message: message,
                    ai_reply: reply.slice(0, 300),
                    source,
                    matched_kb: matched,
                    ip,
                },
            })
        } catch (logErr) {
            console.warn("Failed to log AI activity:", logErr)
        }

        return NextResponse.json({ reply, source, chat })
    } catch (error) {
        console.error("AI support error:", error)
        return NextResponse.json({
            reply: "مرحباً بك! أنا آلي الدعم الذكي لأكاديمية المنارة. كيف يمكنني مساعدتك؟",
            source: "fallback",
        })
    }
}
