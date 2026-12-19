/** How a teacher receives a withdrawal. Shared by the teacher page, the request API and the admin withdrawals page. */

export const PAYOUT_METHODS = [
    { id: "instapay", label: "إنستاباي", field: "عنوان إنستاباي أو رقم الموبايل", placeholder: "name@instapay أو 01xxxxxxxxx" },
    { id: "vodafone_cash", label: "فودافون كاش", field: "رقم المحفظة", placeholder: "01xxxxxxxxx" },
    { id: "etisalat_cash", label: "اتصالات كاش", field: "رقم المحفظة", placeholder: "01xxxxxxxxx" },
    { id: "orange_cash", label: "أورنج كاش", field: "رقم المحفظة", placeholder: "01xxxxxxxxx" },
    { id: "we_pay", label: "WE Pay", field: "رقم المحفظة", placeholder: "01xxxxxxxxx" },
    { id: "bank", label: "تحويل بنكي", field: "رقم الحساب أو IBAN", placeholder: "EG00 0000 0000 ..." },
] as const

export type PayoutMethod = (typeof PAYOUT_METHODS)[number]["id"]
export type Payout = { method: PayoutMethod; account: string; account_name: string; bank_name?: string | null }

export const payoutLabel = (id?: string | null) => PAYOUT_METHODS.find((m) => m.id === id)?.label || "—"

const clean = (v: unknown, max: number) => String(v || "").replace(/[<>]/g, "").trim().slice(0, max);

/** Returns the cleaned payout details, or an Arabic error message. */
export function checkPayout(x: any): Payout | string {
    const m = PAYOUT_METHODS.find((p) => p.id === x?.method);
    if (!m) return "اختار هتستلم الفلوس إزاي";
    const account = clean(x.account, 60);
    const account_name = clean(x.account_name, 80);
    if (account_name.length < 3) return "اكتب اسم صاحب الحساب زي ما هو مسجل";
    if (m.id === "bank") {
        const bank_name = clean(x.bank_name, 60);
        if (bank_name.length < 2) return "اكتب اسم البنك";
        if (account.replace(/\s/g, "").length < 8) return "رقم الحساب أو IBAN مش صحيح";
        return { method: m.id, account, account_name, bank_name };
    }
    if (m.id === "instapay") {
        if (!/^01[0125]\d{8}$/.test(account) && !/^[\w.-]{3,40}@instapay$/i.test(account)) return "اكتب عنوان إنستاباي (name@instapay) أو رقم موبايل صحيح";
        return { method: m.id, account, account_name };
    }
    if (!/^01[0125]\d{8}$/.test(account)) return "رقم المحفظة لازم يكون رقم موبايل مصري صحيح (01xxxxxxxxx)";
    return { method: m.id, account, account_name };
}
