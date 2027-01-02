/** Email HTML: tables + inline styles only, because mail apps ignore modern CSS. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://manara-academy.vercel.app").replace(/\/$/, "");

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const FONT = "font-family:'Segoe UI',Tahoma,Arial,sans-serif;";

function layout(o: { preview: string; title: string; paragraphs: string[]; button: { label: string; url: string }; notes: string[] }) {
    const url = esc(o.button.url);
    return `<!DOCTYPE html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${o.title}</title></head>
<body style="margin:0;padding:0;background:#eef2f7;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${o.preview}</div>
<table role="presentation" dir="rtl" width="100%" cellpadding="0" cellspacing="0" style="background:#eef2f7;"><tr><td align="center" style="padding:28px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:18px;overflow:hidden;">
<tr><td align="center" bgcolor="#0f2f55" style="background:#0f2f55;padding:26px 24px 22px;">
<img src="${SITE_URL}/email-logo.png" width="60" height="60" alt="" style="display:block;border:0;margin:0 auto 10px;">
<div style="${FONT}font-size:20px;font-weight:bold;color:#ffffff;">أكاديمية المنارة</div>
</td></tr>
<tr><td align="right" style="${FONT}padding:30px 28px 8px;text-align:right;color:#12243d;">
<h1 style="margin:0 0 14px;font-size:22px;line-height:1.5;color:#12243d;">${o.title}</h1>
${o.paragraphs.map((p) => `<p style="margin:0 0 14px;font-size:16px;line-height:1.8;color:#3b4b61;">${p}</p>`).join("\n")}
</td></tr>
<tr><td align="center" style="padding:10px 28px 26px;">
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td align="center" bgcolor="#f0a63a" style="border-radius:12px;background:#f0a63a;">
<a href="${url}" target="_blank" style="${FONT}display:inline-block;padding:15px 34px;font-size:17px;font-weight:bold;color:#12243d;text-decoration:none;">${o.button.label}</a>
</td></tr></table>
</td></tr>
<tr><td style="padding:0 28px 26px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="right" bgcolor="#f4f7fb" style="${FONT}background:#f4f7fb;border-radius:12px;padding:14px 18px;text-align:right;font-size:14px;line-height:1.9;color:#53637a;">
${o.notes.join("<br>")}
</td></tr></table></td></tr>
<tr><td align="right" style="${FONT}padding:0 28px 28px;text-align:right;font-size:12px;line-height:1.8;color:#7b8798;">
الزرار مش شغال؟ انسخ اللينك ده وافتحه في المتصفح:<br>
<a href="${url}" dir="ltr" style="color:#2563a8;word-break:break-all;">${url}</a>
</td></tr>
</table>
<div style="${FONT}padding:18px 12px 0;font-size:12px;color:#7b8798;">المدرس يشرح، والطالب يفهم، وولي الأمر يطمّن.</div>
</td></tr></table>
</body></html>`;
}

function helloTo(name?: string | null) {
    const first = String(name || "").trim().split(/\s+/)[0].slice(0, 30);
    return first ? `أهلاً ${first}،` : "أهلاً بيك،";
}

export function passwordResetEmail(o: { name?: string | null; url: string }) {
    const hello = helloTo(o.name);
    const notes = ["اللينك شغال لمدة ساعة، ولمرة واحدة بس.", "لو مش إنت اللي طلبت، تجاهل الرسالة وكلمة المرور هتفضل زي ما هي."];
    return {
        subject: "اختار كلمة مرور جديدة لحسابك في المنارة",
        html: layout({
            preview: "اللينك شغال لمدة ساعة",
            title: "كلمة مرور جديدة",
            paragraphs: [esc(hello), "وصلنا طلب لتغيير كلمة مرور حسابك. اضغط الزرار واختار كلمة مرور جديدة."],
            button: { label: "اختار كلمة مرور جديدة", url: o.url },
            notes,
        }),
        text: `${hello}\n\nوصلنا طلب لتغيير كلمة مرور حسابك في أكاديمية المنارة. افتح اللينك واختار كلمة مرور جديدة:\n${o.url}\n\n${notes.join("\n")}`,
    };
}

export function adminCodeEmail(code: string) {
    const notes = ["الكود شغال 10 دقايق ولمرة واحدة.", "لو مش إنت اللي بتدخل، يبقى حد عرف كلمة المرور: غيّرها فورًا وماتديش الكود لحد."];
    return {
        subject: `كود دخول الأدمن: ${code}`,
        html: layout({
            preview: "الكود شغال 10 دقايق",
            title: "كود الدخول",
            paragraphs: ["في محاولة دخول لحساب الأدمن من متصفح جديد. اكتب الكود ده في صفحة الدخول:", `<span dir="ltr" style="display:block;text-align:center;font-size:34px;font-weight:bold;letter-spacing:8px;color:#12243d;">${code}</span>`],
            button: { label: "افتح المنصة", url: `${SITE_URL}/login` },
            notes,
        }),
        text: `كود دخول الأدمن في أكاديمية المنارة: ${code}\n\n${notes.join("\n")}`,
    };
}

export function passwordLimitEmail(o: { name?: string | null; message: string; from: string }) {
    const hello = helloTo(o.name);
    const notes = ["لو مش إنت اللي بتغيّر كلمة المرور، كلم الدعم فورًا وغيّر باسورد إيميلك كمان."];
    return {
        subject: "وصلت لأقصى عدد لتغيير كلمة المرور الشهر ده",
        html: layout({
            preview: `تقدر تغيّرها تاني من ${o.from}`,
            title: "مش هينفع نغيّرها دلوقتي",
            paragraphs: [esc(hello), esc(o.message), "لو فاكر كلمة المرور الحالية، تقدر تدخل بيها عادي."],
            button: { label: "سجّل دخولك", url: `${SITE_URL}/login` },
            notes,
        }),
        text: `${hello}\n\n${o.message}\n\nتسجيل الدخول: ${SITE_URL}/login\n\n${notes.join("\n")}`,
    };
}