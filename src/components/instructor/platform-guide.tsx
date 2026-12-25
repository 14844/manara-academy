"use client"

import { useState } from "react"
import Link from "next/link"
import {
    BookOpen,
    Layers,
    Video,
    FileText,
    ClipboardCheck,
    ClipboardPaste,
    PlayCircle,
    PenLine,
    Users,
    FileBarChart,
    MessagesSquare,
    Share2,
    Ticket,
    TrendingUp,
    Wallet,
    Crown,
    ShieldCheck,
    FlaskConical,
    Settings,
    Home,
    Send,
    PencilRuler,
    ChevronLeft,
    Lightbulb,
} from "lucide-react"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog"

/**
 * The platform catalog for teachers. Every card opens step-by-step instructions using the exact
 * button names on the screens. Shown in the welcome tour (compact) and at /instructor/guide.
 */
type Feature = {
    id: string
    Icon: React.ComponentType<{ className?: string }>
    title: string
    what: string
    why: string
    href?: string
    tint: string
    steps: string[]
    notes?: string[]
}

export const GUIDE_FEATURES: Feature[] = [
    {
        id: "new-course",
        Icon: BookOpen,
        title: "إنشاء كورس جديد",
        what: "تعمل كورس ببياناته وسعره وغلافه وتبعته للمراجعة.",
        why: "أول خطوة علشان يبقى عندك مكان طلابك يشتركوا فيه.",
        href: "/instructor/courses/new",
        tint: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
        steps: [
            "من القائمة ادخل (كورساتي) واضغط (إنشاء كورس جديد)، أو اضغط (كورس جديد) فوق.",
            "اكتب (عنوان الكورس) — 5 حروف على الأقل.",
            "اكتب (وصف الكورس) — 20 حرف على الأقل، واشرح الطالب هيتعلم إيه.",
            "اختار (المادة الدراسية) و(الصف الدراسي)، أو (غير مرتبط بصف) لو كورس عام.",
            "اكتب (السعر) بالجنيه و(المدة) بالساعات.",
            "غلاف الكورس (اختياري): اضغط (رفع غلاف الكورس) واختار صورة JPG أو PNG أو WEBP لحد 10 ميجا، وبعدين (بدء الرفع للسيرفر).",
            "اضغط (المتابعة للمحتوى) واعمل الوحدات وأسماء الدروس بـ (إضافة وحدة جديدة) و +.",
            "اضغط (مراجعة الكورس): الكورس بيتبعت للإدارة ويبقى (قيد المراجعة)، وبعد الموافقة يبقى (منشور).",
        ],
        notes: ["بعد ما تعمل الكورس كمّل المحتوى من (إدارة المحتوى والدروس) على كارت الكورس.", "السعر بيتقفل أول ما أول طالب يشترك، ولو محتاج تغيّره كلّم الدعم."],
    },
    {
        id: "content",
        Icon: Layers,
        title: "الوحدات والدروس",
        what: "تقسّم الكورس لوحدات، وجوه كل وحدة فيديوهات وملفات وواجبات واختبارات.",
        why: "الطالب يمشي بخطة واضحة خطوة بخطوة.",
        href: "/instructor/courses",
        tint: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400",
        steps: [
            "من (كورساتي) اضغط (إدارة المحتوى والدروس) على الكورس.",
            "في تاب (المحتوى والدروس) اضغط (إضافة وحدة جديدة) واكتب اسم الوحدة مكان (وحدة جديدة).",
            "تحت الوحدة اختار نوع الدرس: (فيديو) أو (ملف / ملخص) أو (واجب منزلي) أو (اختبار).",
            "اكتب عنوان الدرس مكان (عنوان المحتوى) وكمّل بياناته (شوف كروت الفيديو والملفات والامتحانات).",
            "مهم جداً: اضغط (حفظ التعديلات) فوق. مفيش حاجة بتتحفظ من غيرها.",
        ],
        notes: [
            "لو الكورس مربوط بصف، الطالب مش هيفتح الدرس اللي بعده غير لما يخلص الامتحان أو الواجب اللي قبله (والامتحان لازم يجيب فيه 50% على الأقل).",
            "زرار الحذف (🗑) بيسألك الأول. ولو مسحت حاجة بالغلط اضغط (إلغاء التعديلات) قبل الحفظ.",
            "تغيّر الترتيب بالأسهم ↑ ↓ جنب الوحدة أو الدرس. لو الدرس أول أو آخر الوحدة، السهم بينقله للوحدة اللي قبلها أو بعدها.",
            "من تاب (المعلومات الأساسية) تعدّل العنوان والغلاف والوصف والمادة والصف.",
        ],
    },
    {
        id: "video",
        Icon: Video,
        title: "رفع الفيديوهات",
        what: "ترفع فيديو الشرح من جهازك، أو تحط لينك يوتيوب.",
        why: "الطالب يتفرج على شرحك جوه المنصة باسمه ومحمي.",
        href: "/instructor/courses",
        tint: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
        steps: [
            "في إدارة الكورس، تحت الوحدة اضغط (فيديو) واكتب عنوان الدرس.",
            "عندك طريقتين: تلصق لينك يوتيوب أو لينك مباشر في (مسار الفيديو / الرابط)، أو تضغط (رفع فيديو).",
            "لو اخترت (رفع فيديو): اضغط (اختر ملف الفيديو) واختار الملف (MP4 أو WEBM أو MOV أو AVI، لحد 1 جيجا).",
            "اضغط (بدء الرفع للسيرفر) واستنى شريط التقدم لحد ما يظهر (تم حفظ الملف بنجاح). متقفلش الصفحة وقت الرفع.",
            "اكتب في (وصف الدرس) أي ملاحظات أو نقاط مهمة للطلاب (اختياري).",
            "اضغط (حفظ التعديلات) فوق.",
        ],
        notes: ["لو الفيديو أكبر من 1 جيجا، اضغطه ببرنامج ضغط أو قسّمه لجزئين.", "تقدر تضيف أسئلة تظهر جوه الفيديو (شوف كارت أسئلة جوه الفيديو)."],
    },
    {
        id: "files",
        Icon: FileText,
        title: "الملفات والملخصات",
        what: "ترفع ملخصات PDF أو Word أو صور للطلاب.",
        why: "الطالب يلاقي مذكرتك جنب الشرح.",
        href: "/instructor/courses",
        tint: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
        steps: [
            "تحت الوحدة اضغط (ملف / ملخص) واكتب عنوانه.",
            "اضغط (رفع ملف) واختار الملف: PDF أو Word أو صورة، لحد 100 ميجا.",
            "أو الصق لينك في (رابط الملف / التحميل) لو الملف مرفوع في حتة تانية.",
            "اكتب إرشادات للطالب في (وصف أو إرشادات الملف التعليمي) لو محتاج.",
            "اضغط (حفظ التعديلات).",
        ],
        notes: ["ملفات ZIP و RAR مش مقبولة. ارفع PDF بدلها."],
    },
    {
        id: "exams",
        Icon: ClipboardCheck,
        title: "الامتحانات والواجبات",
        what: "اختيار من متعدد بيتصحح لوحده، ومقالي بتصححه إنت.",
        why: "تعرف مستوى كل طالب من غير ورق.",
        href: "/instructor/courses",
        tint: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
        steps: [
            "تحت الوحدة اضغط (اختبار) أو (واجب منزلي) واكتب العنوان.",
            "للاختبار: حدد (مدة الاختبار بالدقائق). الواجب مالوش وقت.",
            "اضغط (إدارة أسئلة الاختبار) أو (إدارة أسئلة الواجب).",
            "اضغط (سؤال اختيار من متعدد) أو (سؤال مقالي).",
            "اكتب السؤال، وتقدر تضيف صورة بـ (ضيف صورة). حدد (الدرجة).",
            "في الاختيار من متعدد: اكتب الاختيارات (من 2 لـ 6) ودوس على الدايرة جنب الإجابة الصح.",
            "تابع الشريط فوق: لازم يبقى (كله جاهز ✓) قبل ما تقفل.",
            "اضغط (إغلاق وحفظ) وبعدين (حفظ التعديلات) في صفحة الكورس.",
        ],
        notes: [
            "الطالب بيمتحن مرة واحدة بس، ونتيجته بتفضل ظاهرة له. لو حصله ظرف تقدر تسمحله يعيد من ملفه.",
            "في المقالي، الطالب مش بيقدر يلصق إجابة جاهزة، بس يقدر يكتب معادلات كيمياء أو رياضة من زرار (معادلة).",
            "لو عايز الطالب يصوّر إجابته ويرفعها: في السؤال المقالي شغّل (الطالب يقدر يصوّر إجابته ويرفعها). في الواجب شغالة لوحدها، وفي الامتحان مقفولة لحد ما تشغلها.",
            "تقدر تكتب معادلات في السؤال والاختيارات من زرار (ضيف معادلة) أو علامة ∑. ولو لصقت سؤال من ChatGPT أو Gemini فيه معادلات، هتتحول لمعادلات مظبوطة لوحدها.",
            "الإجابات الصح مش بتوصل لجهاز الطالب خالص، فمحدش يقدر يغش منها.",
        ],
    },
    {
        id: "bulk",
        Icon: ClipboardPaste,
        title: "لصق أسئلة كتير مرة واحدة",
        what: "تلصق امتحان كامل مكتوب عندك بدل ما تكتب سؤال سؤال.",
        why: "توفر وقت كبير في الامتحانات الطويلة.",
        tint: "bg-teal-500/10 text-teal-600 dark:text-teal-400",
        steps: [
            "افتح أسئلة الامتحان واضغط (الصق أسئلة كتير مرة واحدة).",
            "كل سؤال في سطر، واختياراته في السطور اللي تحته.",
            "حط علامة * جنب الاختيار الصح.",
            "سيب سطر فاضي بين كل سؤال والتاني.",
            "السؤال اللي مالوش اختيارات هيتعمل مقالي.",
            "اضغط (ضيف الأسئلة)، وراجعها وعدّل الدرجات لو محتاج.",
        ],
        notes: ["مثال:\n1- عاصمة مصر هي؟\nأ) الإسكندرية\nب) القاهرة *\nج) أسوان\n\n2- اشرح أهمية نهر النيل."],
    },
    {
        id: "video-questions",
        Icon: PlayCircle,
        title: "أسئلة جوه الفيديو",
        what: "سؤال يظهر في دقيقة معينة من الفيديو، والفيديو يقف لحد ما الطالب يجاوب صح.",
        why: "تتأكد إن الطالب مركز مش سايب الفيديو شغال.",
        href: "/instructor/courses",
        tint: "bg-orange-500/10 text-orange-600 dark:text-orange-400",
        steps: [
            "في درس الفيديو انزل لـ (أسئلة تفاعلية جوه الفيديو).",
            "اضغط (شغّل الفيديو وحدد المكان) وشغّله لحد اللحظة اللي عايزها.",
            "اضغط (ضيف سؤال عند اللحظة دي)، أو اضغط (+ سؤال) واكتب الوقت بنفسك (دقيقة:ثانية).",
            "اكتب (نص السؤال) والاختيارات، ودوس على الدايرة جنب الإجابة الصح (الدايرة الخضرا).",
            "اضغط (حفظ التعديلات).",
        ],
        notes: ["لو المعاينة مش متاحة للفيديو، اكتب الوقت بنفسك."],
    },
    {
        id: "grading",
        Icon: PenLine,
        title: "تصحيح المقالي",
        what: "تدي درجة لكل سؤال مقالي وتكتب ملاحظتك للطالب.",
        why: "الطالب يعرف غلطه ويتعلم منه.",
        href: "/instructor/grading",
        tint: "bg-fuchsia-500/10 text-fuchsia-600 dark:text-fuchsia-400",
        steps: [
            "ادخل (تصحيح الإجابات) من القائمة.",
            "اضغط (بدء التصحيح) على الإجابة اللي مستنية.",
            "اقرا (إجابة الطالب) لكل سؤال، ولو ظهرت علامة لصق يبقى الطالب حاول يلصق إجابة.",
            "اكتب الدرجة في (رصد الدرجة).",
            "اكتب ملاحظتك في (ملاحظتك للطالب على السؤال ده). الطالب هيشوفها في المراجعة.",
            "اضغط (اعتماد التصحيح وحفظ النتيجة).",
        ],
        notes: ["تقدر تصحح كمان من ملف الطالب بزرار (تصحيح الآن)."],
    },
    {
        id: "students",
        Icon: Users,
        title: "ملف الطالب والإعادة والاستبعاد",
        what: "تشوف كل حاجة عن الطالب، وتسمحله يعيد امتحان، أو توقفه مؤقتاً.",
        why: "صورة كاملة عن كل طالب في مكان واحد.",
        href: "/instructor/students",
        tint: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
        steps: [
            "ادخل (الطلاب) ودوّر بالاسم أو الإيميل أو الموبايل، واضغط (عرض الملف الكامل).",
            "هتلاقي: تقدّمه في كورساتك، درجاته، رقمه ورقم ولي أمره، وطلبات الدعم والإعادات.",
            "تسمحله يعيد امتحان: في (سجل الاختبارات والواجبات) اضغط (↻ اسمحله يعيد الامتحان)، اختار السبب، واضغط (اسمحله بمحاولة جديدة). نتيجته القديمة بتفضل محفوظة.",
            "توقفه مؤقتاً (مثلاً مسلّمش الواجب): اضغط (استبعاد الطالب مؤقتاً)، اختار السبب واكتب ملاحظة، واضغط (استبعاد مؤقت). الطالب بيشوف السبب وزرار واتساب يكلّمك.",
            "ترجّعه: اضغط (فك الاستبعاد المؤقت).",
        ],
        notes: ["(استبعاد من الكورسات) بيشيل الطالب نهائياً ومفيش رجوع، فاستخدمه بحذر.", "علشان زرار الواتساب يشتغل لازم رقمك يكون متسجل في حسابك."],
    },
    {
        id: "reports",
        Icon: FileBarChart,
        title: "تقارير أولياء الأمور",
        what: "لينك ثابت لكل ولي أمر، فيه اللي ابنه عمله كل يوم ودرجاته واللي لسه عليه، وبيتحدّث لوحده.",
        why: "ولي الأمر مطمن، والطالب بيكمل معاك.",
        href: "/instructor/reports",
        tint: "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400",
        steps: [
            "ادخل (تقارير أولياء الأمور) واختار الكورس.",
            "اضغط (ابعت لولي الأمر): واتساب بيفتح والرسالة واللينك مكتوبين.",
            "مرة واحدة كفاية: ولي الأمر بيفتح نفس اللينك أي يوم من غير حساب.",
            "عايز تقوله حاجة؟ اضغط (ملاحظة) وهتظهر في صفحته.",
        ],
        notes: [
            "اللينك مالوش مدة. لو وصل لحد غلط، غيّره من (ملاحظة) والقديم بيقف فوراً.",
            "(تقرير كامل الصف) بيطلعلك تقرير لكل الطلاب تقدر تطبعه PDF.",
            "في باقة النخبة: ملخص الأسبوع بيتكتب لوحده لكل ولي أمر، وانت تضغط إرسال بس.",
        ],
    },
    {
        id: "requests",
        Icon: MessagesSquare,
        title: "طلبات الطلاب (الدعم)",
        what: "شكاوى طلابك اللي تخص كورسك بيحوّلهالك دعم المنصة في نفس المحادثة.",
        why: "مش مضطر ترد على كل حاجة، بيوصلك بس اللي يخصك.",
        href: "/instructor/requests",
        tint: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
        steps: [
            "ادخل (طلبات الطلاب). اللي مستنياك هتلاقيها في (مستنية ردك).",
            "افتح الطلب واقرا المحادثة. لو فيه صور من الطالب هتظهرلك.",
            "اكتب ردك في (اكتب ردك للطالب) واضغط إرسال. ولو عايز تكتب حاجة للدعم بس اختار (ملاحظة داخلية).",
            "لو الطالب محتاج يعيد امتحان: اضغط (اسمح بإعادة امتحان)، اختار الامتحان والسبب.",
            "لو الشكوى مش تبعك (مثلاً مشكلة دفع): اضغط (مش تبعي، رجّعه للمنصة) واكتب السبب.",
            "لما تخلص اضغط (اقفل الطلب) واختار (اتحلت) أو (متحلتش).",
        ],
        notes: ["عندك 24 ساعة ترد. بعدها دعم المنصة يقدر يسترجع الطلب ويكمّل مع الطالب."],
    },
    {
        id: "share",
        Icon: Share2,
        title: "إزاي طلابك يشتركوا",
        what: "تبعت لينك الكورس، والطالب يعمل حساب ويدفع من محفظته.",
        why: "مفيش تحصيل يدوي.",
        href: "/instructor/courses",
        tint: "bg-lime-500/10 text-lime-700 dark:text-lime-400",
        steps: [
            "من (كورساتي) افتح قايمة الكورس (⋮) واضغط (معاينة الصفحة).",
            "انسخ لينك الصفحة وابعته على جروباتك وصفحاتك.",
            "الطالب يفتح اللينك، يعمل حساب أو يدخل، ويشحن محفظته.",
            "يضغط (الاشتراك وشراء الكورس الآن) ويأكد، ويبدأ على طول بـ (دخول للكورس).",
        ],
        notes: ["لو عندك كوبون، الطالب بيكتبه في (هل لديك كوبون خصم؟) قبل ما يشترك."],
    },
    {
        id: "coupons",
        Icon: Ticket,
        title: "كوبونات الخصم",
        what: "كود خصم بنسبة على كورس من كورساتك.",
        why: "عروض بداية الموسم أو للطلاب المتفوقين.",
        href: "/instructor/coupons",
        tint: "bg-orange-500/10 text-orange-600 dark:text-orange-400",
        steps: [
            "ادخل (إدارة الكوبونات).",
            "اكتب (كود الخصم)، مثلاً SAFWA20.",
            "حدد (نسبة الخصم) من 1 لـ 100%.",
            "حدد (أقصى عدد استخدام) — اختياري.",
            "اختار الكورس من (تطبيق على كورس).",
            "اضغط (تفعيل الكود الجديد). تقدر توقفه أو تمسحه في أي وقت.",
        ],
        notes: ["الكوبونات متاحة في باقة المحترف والنخبة.", "الكود لازم يكون مش مستخدم قبل كده على المنصة."],
    },
    {
        id: "earnings",
        Icon: TrendingUp,
        title: "الإحصائيات والأرباح",
        what: "مبيعاتك، عمولة المنصة، نصيبك، وأداء كل كورس.",
        why: "تعرف إيه اللي ماشي كويس بالأرقام.",
        href: "/instructor/earnings",
        tint: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400",
        steps: [
            "(الإحصائيات): الطلاب الجدد، اللي دفعه الطلاب، عمولة المنصة، نصيبك، وأداء كل كورس والكوبونات المستخدمة.",
            "(أرباحي): حدد الفترة من (من) و(إلى) وشوف المبيعات شهر بشهر ونصيبك من كل عملية.",
        ],
    },
    {
        id: "withdraw",
        Icon: Wallet,
        title: "سحب الأرباح",
        what: "تسحب المبلغ اللي عايزه على إنستاباي أو محفظتك أو حسابك البنكي.",
        why: "فلوسك توصلك من غير كشوفات.",
        href: "/instructor/withdrawals",
        tint: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
        steps: [
            "ادخل (المحفظة والسحب).",
            "اضغط (طلب سحب الأرباح الآن).",
            "اكتب المبلغ اللي عايزه (أو دوس على الرصيد كله).",
            "اختار هتستلم إزاي: إنستاباي، محفظة موبايل (فودافون / اتصالات / أورنج / WE)، أو تحويل بنكي، واكتب الرقم واسم صاحب الحساب.",
            "اضغط (تأكيد إرسال الطلب).",
            "الطلب بيبقى (قيد المراجعة)، والتحويل بيتم خلال 48 ساعة عمل، وبعدها يبقى (تم الدفع).",
        ],
        notes: ["بيانات الاستلام بتتحفظ، فالمرة الجاية مش هتكتبها تاني.", "تقدر تطلب سحب مرة كل 7 أيام، وبشرط مفيش طلب لسه بيتراجع. الطلب المرفوض مش بيتحسب، وتقدر تطلب تاني فوراً."],
    },
    {
        id: "team",
        Icon: Users,
        title: "تيمي",
        what: "تعمل حسابات لمساعدينك، وكل واحد يشوف القسم بتاعه بس.",
        why: "توزّع الشغل من غير ما تدي حد باسوردك.",
        href: "/instructor/team",
        tint: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400",
        steps: [
            "ادخل (تيمي) واضغط (ضيف عضو).",
            "اكتب اسمه وإيميله وباسورد من عندك، واختار قسم أو أكتر: المحتوى، التصحيح والتقارير، متابعة الطلاب، الدعم، المالية.",
            "ابعتله الإيميل والباسورد، وهيدخل من صفحة تسجيل الدخول العادية.",
            "كل حاجة يعملها بتتسجل باسمه في (سجل الشغل)، وإنت بس اللي بتشوفه.",
        ],
        notes: ["متاح في باقة المحترف (لحد 5) والنخبة (لحد 14).", "السحب ورقم الاستلام والباقة وحذف الكورس ليك إنت بس.", "تقدر توقف أي عضو أو تغيّر الباسورد بتاعه في أي وقت، وبيخرج فوراً."],
    },
    {
        id: "plan",
        Icon: Crown,
        title: "الباقات",
        what: "البداية مجانية بعمولة 15%، المحترف 10% وفيه كوبونات وتيم لحد 5، والنخبة 5% وفيها رسالة أسبوعية جاهزة لكل ولي أمر وتيم لحد 14.",
        why: "كل ما تكبر عمولة المنصة بتقل.",
        href: "/instructor/plan",
        tint: "bg-yellow-500/10 text-yellow-700 dark:text-yellow-400",
        steps: ["ادخل (باقتي).", "اختار عدد الشهور.", "اضغط (رقّي لباقة ...) وبعدين (إرسال الطلب).", "هنتواصل معاك للدفع، وبعدها الباقة تتفعل."],
        notes: ["لو الباقة المدفوعة خلصت بترجع لباقة البداية تلقائياً."],
    },
    {
        id: "protection",
        Icon: ShieldCheck,
        title: "حماية المحتوى",
        what: "الفيديوهات عليها علامة مائية باسم الطالب، والحساب مربوط بأجهزته.",
        why: "مجهودك ميتسرقش ومحدش يتفرج ببلاش.",
        tint: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
        steps: ["الحماية شغالة لوحدها على كل كورساتك، مش محتاج تعمل حاجة."],
    },
    {
        id: "labs",
        Icon: FlaskConical,
        title: "المختبرات الافتراضية",
        what: "تجارب علوم تفاعلية الطالب بيجربها بنفسه.",
        why: "يفهم بإيده بدل ما يحفظ.",
        tint: "bg-fuchsia-500/10 text-fuchsia-600 dark:text-fuchsia-400",
        steps: ["المختبرات متاحة لكل الطلاب على المنصة. ممكن تقولهم يجربوا التجربة بعد الشرح."],
    },
    {
        id: "settings",
        Icon: Settings,
        title: "بياناتك والإعدادات",
        what: "صورتك الشخصية، وبياناتك اللي بيشوفها الطلاب.",
        why: "شكل احترافي قدام طلابك.",
        href: "/instructor/settings",
        tint: "bg-muted text-foreground",
        steps: [
            "ادخل (الإعدادات) واضغط على الصورة علشان تغيّرها.",
            "الاسم والمادة والنبذة والإيميل والرقم بتتعدّل من إدارة المنصة: كلّمنا من زرار المحادثة واختار (الحساب والتفعيل).",
        ],
    },
]

export const GUIDE_STEPS = [
    { Icon: PencilRuler, title: "جهّز كورسك", text: "اعمل الكورس ونزّل الدروس والامتحانات، وابعته للمراجعة. بنراجعه ونفعّله في أسرع وقت." },
    { Icon: Send, title: "ابعت اللينك لطلابك", text: "شارك لينك الكورس على جروباتك وصفحاتك. الطالب بيعمل حساب ويشترك من محفظته." },
    { Icon: ClipboardCheck, title: "تابع وصحّح", text: "تابع تقدّمهم، صحّح المقالي، ورد على طلباتهم، وابعت تقارير لأولياء الأمور." },
]

export function GuideIdea() {
    return (
        <div className="rounded-2xl bg-primary/5 p-5 space-y-2">
            <div className="flex items-center gap-2 font-black text-lg">
                <Home className="h-5 w-5 text-primary" /> المنارة بيتك الرقمي مع طلابك
            </div>
            <p className="text-sm leading-relaxed">
                خلّينا نكون واضحين: <b>إحنا مش بنجيبلك طلاب</b>. إنت اللي عندك طلابك وسمعتك، وإحنا بنوفرلك <b>مكان واحد منظم ومحمي</b> يجمعك بيهم: تشرح، وتمتحن، وتتابع، وتتحاسب، من غير جروبات واتساب ولا ورق ولا فيديوهات بتتسرّب.
            </p>
        </div>
    )
}

export function GuideSteps() {
    return (
        <div className="grid sm:grid-cols-3 gap-3">
            {GUIDE_STEPS.map((s, i) => (
                <div key={s.title} className="rounded-2xl border bg-card p-4 space-y-1.5">
                    <div className="flex items-center gap-2 font-black">
                        <span className="h-7 w-7 rounded-full bg-primary/10 text-primary text-sm flex items-center justify-center">{i + 1}</span>
                        {s.title}
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">{s.text}</p>
                </div>
            ))}
        </div>
    )
}

/** compact: icon + title only (welcome tour). Otherwise every card opens its step-by-step guide. */
export function GuideFeatures({ compact }: { compact?: boolean }) {
    const [open, setOpen] = useState<Feature | null>(null)
    if (compact) {
        return (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {GUIDE_FEATURES.map((f) => (
                    <div key={f.id} className="rounded-xl border bg-card p-2.5 flex items-center gap-2">
                        <span className={`h-8 w-8 shrink-0 rounded-lg flex items-center justify-center ${f.tint}`}>
                            <f.Icon className="h-4 w-4" />
                        </span>
                        <span className="font-bold text-xs">{f.title}</span>
                    </div>
                ))}
            </div>
        )
    }
    return (
        <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {GUIDE_FEATURES.map((f) => (
                    <button key={f.id} type="button" onClick={() => setOpen(f)} className="text-right rounded-2xl border bg-card p-4 space-y-2 hover:shadow-sm hover:border-primary/40 transition">
                        <div className="flex items-center gap-2">
                            <span className={`h-9 w-9 shrink-0 rounded-xl flex items-center justify-center ${f.tint}`}>
                                <f.Icon className="h-5 w-5" />
                            </span>
                            <span className="font-black text-sm flex-1">{f.title}</span>
                            <ChevronLeft className="h-4 w-4 text-muted-foreground" />
                        </div>
                        <p className="text-xs leading-relaxed">{f.what}</p>
                        <p className="text-[11px] font-bold text-primary">{f.steps.length > 1 ? `${f.steps.length} خطوات — اضغط واعرف إزاي` : "اضغط واعرف أكتر"}</p>
                    </button>
                ))}
            </div>

            <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
                <DialogContent className="font-arabic sm:max-w-2xl w-[calc(100%-1.5rem)] max-h-[88vh] overflow-y-auto" dir="rtl">
                    {open && (
                        <>
                            <DialogHeader>
                                <DialogTitle className="flex items-center gap-2 text-xl">
                                    <span className={`h-9 w-9 rounded-xl flex items-center justify-center ${open.tint}`}>
                                        <open.Icon className="h-5 w-5" />
                                    </span>
                                    {open.title}
                                </DialogTitle>
                                <DialogDescription className="text-right leading-relaxed">
                                    {open.what} <b className="text-foreground">الهدف:</b> {open.why}
                                </DialogDescription>
                            </DialogHeader>
                            <ol className="space-y-2.5">
                                {open.steps.map((s, i) => (
                                    <li key={i} className="flex gap-3 text-sm leading-relaxed">
                                        <span className="h-6 w-6 shrink-0 rounded-full bg-primary/10 text-primary text-xs font-black flex items-center justify-center mt-0.5">{i + 1}</span>
                                        <span>{s}</span>
                                    </li>
                                ))}
                            </ol>
                            {open.notes && open.notes.length > 0 && (
                                <div className="rounded-xl bg-amber-500/10 p-3 space-y-1.5">
                                    {open.notes.map((n, i) => (
                                        <p key={i} className="text-xs leading-relaxed whitespace-pre-wrap flex gap-1.5">
                                            <Lightbulb className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-600" />
                                            <span>{n}</span>
                                        </p>
                                    ))}
                                </div>
                            )}
                            {open.href && (
                                <Link href={open.href} onClick={() => setOpen(null)} className="inline-flex items-center justify-center w-full h-10 rounded-xl bg-primary text-primary-foreground text-sm font-bold">
                                    روح للصفحة دي
                                </Link>
                            )}
                        </>
                    )}
                </DialogContent>
            </Dialog>
        </>
    )
}
