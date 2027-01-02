import { PLAN_LIST, formatRate } from "@/lib/plans"

/**
 * The agreement every teacher accepts before the account is activated.
 * DRAFT for a lawyer to review. Changing the text? Change AGREEMENT_VERSION too: every teacher is then asked again,
 * and what was accepted before stays stored word for word (teacher_agreements).
 * Written without tashkeel: the PDF engine puts those marks in the wrong place.
 */
export const AGREEMENT_VERSION = "2027-01-01-2"
/** The terms of use behind the signup checkbox (src/app/terms). Change the date when that text changes. */
export const TERMS_VERSION = "2027-01-01"
/** The platform's side of the contract. Empty fields are printed as blank lines until the lawyer settles them. */
export const PLATFORM = {
    name: "إدارة منصة أكاديمية المنارة",
    website: "manara-academy.vercel.app",
    representative: "",
    capacity: "",
}

export type AgreementSection = { title: string; items: string[] }

const rates = PLAN_LIST.map((p) => `باقة ${p.name}: ${formatRate(p.commissionRate)}${p.monthlyPrice ? ` باشتراك شهري ${p.monthlyPrice} جنيه` : " بدون اشتراك شهري"}`).join("، ")

export const AGREEMENT: AgreementSection[] = [
    {
        title: "تمهيد وتعريفات",
        items: [
            "يدير الطرف الأول منصة إلكترونية تعليمية لعرض الكورسات وبيعها، ويرغب الطرف الثاني في تقديم محتواه التعليمي من خلالها. ويعد هذا التمهيد وبيانات الطرفين جزءا لا يتجزأ من الاتفاقية.",
            'يقصد بكلمة "المنصة" الطرف الأول وموقعه الإلكتروني، وبكلمة "المدرس" الطرف الثاني الموضحة بياناته في الاتفاقية، وبكلمة "المحتوى" كل ما ينشره المدرس من فيديوهات وملفات وامتحانات ونصوص.',
            "العلاقة بين الطرفين علاقة تعاقد بين طرفين مستقلين، ولا تنشئ علاقة عمل أو شراكة أو وكالة بينهما.",
        ],
    },
    {
        title: "إقرارات المدرس",
        items: [
            "يقر المدرس بأنه بلغ 21 سنة ميلادية كاملة، أو بأن لديه صفة قانونية تسمح له بالتعاقد ويلتزم بتقديم ما يثبتها عند الطلب.",
            "يقر المدرس بأن اسمه ورقم إثبات شخصيته وعنوانه وكل بياناته صحيحة وتخصه شخصيا، ويتحمل وحده المسؤولية عن أي بيان غير صحيح، ويلتزم بإبلاغ المنصة بأي تغيير فيها.",
            "يقر المدرس بأنه حاصل على ما يلزمه من مؤهلات أو تصاريح أو موافقات من جهة عمله أو أي جهة مختصة لممارسة هذا النشاط، ويتحمل وحده مسؤولية ذلك.",
        ],
    },
    {
        title: "خدمات المنصة",
        items: [
            "توفر المنصة للمدرس مكانا لعرض محتواه واستقبال اشتراكات الطلاب ومتابعتهم.",
            "تبذل المنصة عناية معقولة لحماية المحتوى بوسائل تقنية، ولا تضمن منع النسخ أو التصوير منعا كاملا.",
            "لا تضمن المنصة عددا معينا من الطلاب أو مبلغا معينا من الأرباح.",
        ],
    },
    {
        title: "التزامات المدرس",
        items: [
            "يلتزم المدرس بأن يكون وصف الكورس وسعره ومحتواه حقيقيا، وبتقديم ما أعلن عنه للطالب كاملا.",
            "يلتزم المدرس بأن يكون المحتوى والتعامل مع الطلاب لائقا وخاليا من أي مخالفة للقانون أو الآداب العامة.",
            "يلتزم المدرس بالحفاظ على سرية بيانات دخوله، ويسأل عن كل ما يتم من خلال حسابه، بما في ذلك أعمال من يضيفهم إلى فريقه.",
            "يلتزم المدرس بألا يطلب من طالب وصل إليه عن طريق المنصة أن يدفع خارجها مقابل محتوى منشور عليها.",
        ],
    },
    {
        title: "الملكية الفكرية",
        items: [
            "يظل المحتوى ملكا للمدرس، ولا تنقل هذه الاتفاقية ملكيته إلى المنصة.",
            "يمنح المدرس المنصة ترخيصا غير حصري بتخزين المحتوى وعرضه للطلاب المشتركين، وبعرض اسمه وصورته وبيانات الكورس للتعريف به، وذلك طوال مدة الاتفاقية وما يلزم لتنفيذ البند الخاص بحقوق الطلاب بعد انتهائها.",
            "يضمن المدرس أنه مالك المحتوى أو مصرح له باستخدامه، وأنه لا يعتدي على حقوق الغير.",
            "لا تبيع المنصة المحتوى خارجها، ولا تنشر فيديوهات الدروس في إعلاناتها، إلا بموافقة المدرس.",
        ],
    },
    {
        title: "العمولة والباقات",
        items: [
            `تستحق المنصة نسبة من كل عملية بيع حسب باقة المدرس وقت البيع، وهي: ${rates}.`,
            "عند انتهاء الباقة المدفوعة دون تجديد، يعود الحساب إلى باقة البداية ونسبتها.",
            "إذا كان الخصم بكوبون من المدرس، تحسب النسبة على السعر بعد الخصم. وإذا كان بكوبون من المنصة، تتحمل المنصة قيمة الخصم.",
            "يبلغ المدرس بأي تغيير في النسب قبل تطبيقه، ولا يسري التغيير على المبيعات السابقة عليه.",
        ],
    },
    {
        title: "الأرباح والسحب",
        items: [
            "يضاف نصيب المدرس من كل عملية بيع إلى محفظته على المنصة بعد خصم النسبة.",
            "يحق للمدرس تقديم طلب سحب واحد كل 7 أيام، ويتم التحويل خلال 48 ساعة عمل بعد مراجعة الطلب.",
            "المدرس مسؤول عن صحة بيانات التحويل التي يقدمها، وتبرأ ذمة المنصة بالتحويل إلى هذه البيانات.",
            "يجوز للمنصة تأجيل صرف المبالغ المرتبطة بنزاع قائم أو باشتباه جدي في احتيال لحين انتهاء المراجعة، مع إبلاغ المدرس بالسبب.",
            "يتحمل كل طرف الضرائب والالتزامات القانونية المستحقة على دخله.",
        ],
    },
    {
        title: "استرجاع المبالغ",
        items: [
            "تخضع طلبات الاسترجاع لسياسة الاسترجاع المنشورة على المنصة.",
            "إذا أعيد ثمن كورس إلى الطالب، يخصم نصيب المدرس من هذه العملية من محفظته. وإذا لم يكف الرصيد، يخصم الباقي من مبيعاته التالية.",
        ],
    },
    {
        title: "بيانات الطلاب وحمايتهم",
        items: [
            "يلتزم المدرس وفريقه باستخدام بيانات الطلاب وأولياء الأمور في أغراض التعليم والمتابعة فقط.",
            "يحظر نشر هذه البيانات أو بيعها أو مشاركتها مع أي طرف آخر، ويستمر هذا الالتزام بعد انتهاء الاتفاقية.",
            "يراعي المدرس أن من الطلاب من هم دون 18 سنة، ويلتزم بأن يقتصر تواصله معهم على ما يخص الدراسة.",
        ],
    },
    {
        title: "بيانات المدرس",
        items: [
            "يوافق المدرس على أن تحتفظ المنصة باسمه ورقم إثبات شخصيته وتاريخ ميلاده وعنوانه وبيانات الاتصال به، وذلك للتحقق من هويته وتنفيذ الاتفاقية وإثباتها.",
            "لا يطلع على رقم إثبات الشخصية والعنوان إلا إدارة المنصة، ولا يفصح عنهما إلا لمستشاريها القانونيين أو لجهة مختصة في الحدود التي يسمح بها القانون.",
            "تحتفظ المنصة بهذه البيانات طوال مدة الاتفاقية، وبعدها للمدة اللازمة لإثبات الحقوق أو التي يفرضها القانون.",
        ],
    },
    {
        title: "المسؤولية والتعويض",
        items: [
            "يتحمل المدرس وحده المسؤولية عن محتواه، ويلتزم بتعويض المنصة عما يلحقها من أضرار أو مطالبات بسبب مخالفته لهذه الاتفاقية أو اعتداء محتواه على حقوق الغير.",
            "لا يسأل أي طرف عن التأخير أو التوقف الناتج عن قوة قاهرة أو عن أعطال خارجة عن إرادته، مثل انقطاع خدمات الاستضافة أو الدفع أو الإنترنت.",
        ],
    },
    {
        title: "المدة والإيقاف والإنهاء",
        items: [
            "تسري الاتفاقية من وقت موافقة المدرس عليها، وتستمر إلى أن ينهيها أحد الطرفين بإخطار كتابي للطرف الآخر.",
            "يجوز للمنصة إيقاف الحساب عند مخالفة الاتفاقية أو القانون أو ثبوت عدم صحة بيانات المدرس، مع إبلاغه بالسبب.",
            "يحتفظ الطلاب الذين دفعوا قبل الإنهاء بحق الوصول إلى المحتوى الذي اشتركوا فيه، ما لم ترد إليهم مبالغهم.",
            "يصرف للمدرس رصيده المستحق بعد خصم المبالغ المرتجعة، مع تأجيل صرف ما عليه نزاع قائم لحين حله.",
        ],
    },
    {
        title: "الإخطارات والإثبات الإلكتروني",
        items: [
            "يعد الإخطار صحيحا إذا أرسل إلى البريد الإلكتروني المسجل في الحساب أو من خلال المنصة.",
            "يوافق المدرس على أن إدخال بياناته وكتابة اسمه والضغط على زر الموافقة يعد قبولا منه للاتفاقية كاملة، وعلى الاحتجاج بسجلات المنصة الإلكترونية، بما فيها وقت الموافقة ونص الاتفاقية وعنوان الإنترنت ونوع الجهاز، في الإثبات في الحدود التي يقررها القانون.",
        ],
    },
    {
        title: "أحكام عامة",
        items: [
            "إذا عدلت الاتفاقية، تعرض النسخة الجديدة على المدرس للموافقة عليها، وتظل النسخة السابقة محفوظة.",
            "إذا بطل أي بند من بنود الاتفاقية، تظل باقي البنود سارية.",
            "لا يجوز للمدرس التنازل عن الاتفاقية أو عن حسابه للغير دون موافقة كتابية من المنصة.",
            "تخضع الاتفاقية للقانون المصري. ويحل أي خلاف وديا أولا، فإن تعذر ذلك اختصت به المحاكم المصرية المختصة.",
        ],
    },
]

/** At least three words of letters (Arabic or Latin). Returns the cleaned name, or null. */
export function cleanSignerName(v: unknown): string | null {
    if (typeof v !== "string") return null
    const name = v.replace(/\s+/g, " ").trim()
    if (name.length > 100 || !/^[\p{L}\p{M}.'’ -]+$/u.test(name)) return null
    return name.split(" ").filter((w) => w.length > 1).length >= 3 ? name : null
}

export type SignerIdentity = { type: "national_id" | "passport"; number: string; birth_date: string; nationality: string; address: string }

/** Codes 3-4... of the Egyptian national number: where the birth was registered. */
const GOVERNORATE_CODES = ["01", "02", "03", "04", "11", "12", "13", "14", "15", "16", "17", "18", "19", "21", "22", "23", "24", "25", "26", "27", "28", "29", "31", "32", "33", "34", "35", "88"]
const westernDigits = (s: string) => s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
const text = (v: unknown) => (typeof v === "string" ? v.replace(/[<>\u0000-\u001f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim() : "")

function realDate(iso: string, now: Date): boolean {
    const d = new Date(`${iso}T00:00:00Z`)
    return /^\d{4}-\d{2}-\d{2}$/.test(iso) && !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso && d < now
}

export function ageOn(birth: string, now: Date = new Date()): number {
    const [y, m, d] = birth.split("-").map(Number)
    const before = now.getUTCMonth() + 1 < m || (now.getUTCMonth() + 1 === m && now.getUTCDate() < d)
    return now.getUTCFullYear() - y - (before ? 1 : 0)
}

/**
 * Checks what the teacher typed (used by the form and again by the server). Returns the clean identity, or the message to show.
 * This proves the number is well formed, not that it belongs to him.
 */
export function checkIdentity(input: any, now: Date = new Date()): SignerIdentity | string {
    const address = text(input?.address)
    let identity: SignerIdentity
    if (input?.type === "passport") {
        const number = westernDigits(text(input.number)).replace(/\s/g, "").toUpperCase()
        if (!/^[A-Z0-9]{5,20}$/.test(number)) return "رقم جواز السفر مش صحيح"
        const nationality = text(input.nationality)
        if (!/^[\p{L}\p{M} -]{3,40}$/u.test(nationality)) return "اكتب جنسيتك"
        const birth_date = text(input.birth_date)
        if (!realDate(birth_date, now)) return "اختار تاريخ ميلادك"
        identity = { type: "passport", number, birth_date, nationality, address }
    } else {
        const number = westernDigits(text(input?.number)).replace(/[\s-]/g, "")
        if (!/^\d{14}$/.test(number)) return "الرقم القومي لازم يكون 14 رقم"
        const century = { "2": "19", "3": "20" }[number[0]]
        const birth_date = `${century}${number.slice(1, 3)}-${number.slice(3, 5)}-${number.slice(5, 7)}`
        if (!century || !realDate(birth_date, now) || !GOVERNORATE_CODES.includes(number.slice(7, 9))) return "الرقم القومي مش صحيح، راجعه من البطاقة"
        identity = { type: "national_id", number, birth_date, nationality: "مصري", address }
    }
    const age = ageOn(identity.birth_date, now)
    if (age > 100) return "راجع تاريخ الميلاد"
    if (age < 18) return "لازم يكون سنك 18 سنة على الأقل علشان توافق على الاتفاقية"
    if (address.length < 10 || address.length > 200) return "اكتب عنوانك بالتفصيل زي البطاقة"
    return identity
}

/** What the API returns for one stored acceptance. Records of the first version have no identity. */
export type AgreementRecord = {
    user_id: string
    contract_no?: string
    signed_name: string
    account_name?: string
    identity?: SignerIdentity
    platform?: typeof PLATFORM
    email?: string
    phone?: string
    version: string
    text: AgreementSection[]
    text_sha256: string
    accepted_at: string
    ip?: string
    user_agent?: string
}

export const acceptedAtText = (iso: string) => new Date(iso).toLocaleString("ar-EG-u-nu-latn", { dateStyle: "long", timeStyle: "short", timeZone: "Africa/Cairo" }) + " بتوقيت القاهرة"

type Fact = [label: string, value: string]
const filled = (rows: [string, string | undefined][]) => rows.filter((r): r is Fact => !!r[1])

export const signerFacts = (r: AgreementRecord): Fact[] =>
    filled([
        ["الاسم", r.signed_name],
        [r.identity?.type === "passport" ? "رقم جواز السفر" : "الرقم القومي", r.identity?.number],
        ["تاريخ الميلاد", r.identity?.birth_date],
        ["الجنسية", r.identity?.nationality],
        ["العنوان", r.identity?.address],
        ["الموبايل", r.phone],
        ["البريد الإلكتروني", r.email],
    ])

export const proofFacts = (r: AgreementRecord): Fact[] =>
    filled([
        ["وقت الموافقة", acceptedAtText(r.accepted_at)],
        ["رقم العقد", r.contract_no],
        ["نسخة الاتفاقية", r.version],
        ["اسم الحساب", r.account_name],
        ["عنوان الإنترنت (IP)", r.ip],
        ["الجهاز", r.user_agent],
        ["بصمة النص (SHA-256)", r.text_sha256],
    ])
