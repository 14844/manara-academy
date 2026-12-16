// Chemistry engine for the walk-around lab.
// Amounts: metals / solutes in mmol, water in mL, phenolphthalein in drops, soap in mL.

export type Hazard = "flammable" | "corrosive" | "toxic" | "oxidizer" | "water" | "irritant"

export const HAZARD_AR: Record<Hazard, string> = {
    flammable: "قابل للاشتعال",
    corrosive: "كاوي",
    toxic: "سام",
    oxidizer: "مؤكسد",
    water: "يتفاعل بعنف مع الماء",
    irritant: "مهيّج",
}

export type ShelfId = "acids" | "salts" | "solids" | "bench"

export type Reagent = {
    id: string
    ar: string
    en: string
    formula: string
    kind: "solid" | "liquid" | "drops"
    unit: string
    min: number
    max: number
    step: number
    def: number
    safeMax?: number
    shelf: ShelfId
    style: "bottle" | "jar" | "dropper" | "oiljar" | "washbottle" | "ribbon"
    color: string
    hazards: Hazard[]
    tip: string
    danger?: string
    flame?: string
    /** species added for `amt` (g / mL / drops) */
    add: (amt: number) => Record<string, number>
}

const g = (molar: number, sp: string) => (amt: number) => ({ [sp]: (amt / molar) * 1000 })
const sol = (conc: number, sp: string) => (amt: number) => ({ water: amt, [sp]: amt * conc })

export const REAGENTS: Reagent[] = [
    // ---- acids & bases (back wall, left) ----
    {
        id: "hcl", ar: "حمض الهيدروكلوريك المخفف", en: "Hydrochloric acid 1M", formula: "HCl", kind: "liquid", unit: "مل",
        min: 5, max: 200, step: 5, def: 50, shelf: "acids", style: "bottle", color: "#e9f4ff", hazards: ["corrosive"],
        tip: "حمض كاوي: صبّه بالراحة وبعيد عن وشك، ولو نقط على إيدك اغسلها بمية كتير.", add: sol(1, "hcl"),
    },
    {
        id: "vinegar", ar: "الخل (حمض الأسيتيك)", en: "Vinegar", formula: "CH₃COOH", kind: "liquid", unit: "مل",
        min: 5, max: 200, step: 5, def: 80, shelf: "acids", style: "bottle", color: "#fff6dc", hazards: ["irritant"],
        tip: "حمض ضعيف، أمان نسبياً بس ريحته نفّاذة.", add: sol(0.8, "ch3cooh"),
    },
    {
        id: "naoh", ar: "هيدروكسيد الصوديوم", en: "Sodium hydroxide 1M", formula: "NaOH", kind: "liquid", unit: "مل",
        min: 5, max: 200, step: 5, def: 30, shelf: "acids", style: "bottle", color: "#f4f8ff", hazards: ["corrosive"],
        tip: "قاعدة كاوية: أخطر على العين من الحمض نفسه، لازم النضارة.", add: sol(1, "naoh"),
    },
    {
        id: "h2o2", ar: "فوق أكسيد الهيدروجين 6%", en: "Hydrogen peroxide 6%", formula: "H₂O₂", kind: "liquid", unit: "مل",
        min: 5, max: 150, step: 5, def: 50, shelf: "acids", style: "bottle", color: "#f2fbff", hazards: ["oxidizer", "irritant"],
        tip: "مادة مؤكسدة: بتتحلل لأكسجين، خليها بعيد عن النار.", add: sol(1.76, "h2o2"),
    },
    {
        id: "soap", ar: "سائل صابون", en: "Dish soap", formula: "Soap", kind: "liquid", unit: "مل",
        min: 1, max: 30, step: 1, def: 10, shelf: "acids", style: "bottle", color: "#7fd6ff", hazards: [],
        tip: "الصابون بيحبس الغاز في فقاعات فيعمل رغوة.", add: (a) => ({ soap: a }),
    },
    {
        id: "phenol", ar: "دليل الفينولفثالين", en: "Phenolphthalein", formula: "C₂₀H₁₄O₄", kind: "drops", unit: "نقطة",
        min: 1, max: 10, step: 1, def: 3, shelf: "acids", style: "dropper", color: "#ffffff", hazards: ["irritant"],
        tip: "دليل: عديم اللون في الحمض والمتعادل، وبيبقى وردي في القاعدة.", add: (a) => ({ phenol: a, water: a * 0.05 }),
    },
    // ---- salt solutions (back wall, right) ----
    {
        id: "cuso4", ar: "محلول كبريتات النحاس", en: "Copper(II) sulfate 0.5M", formula: "CuSO₄", kind: "liquid", unit: "مل",
        min: 5, max: 200, step: 5, def: 100, shelf: "salts", style: "bottle", color: "#2f7bff", hazards: ["toxic", "irritant"],
        tip: "محلول أزرق سام لو اتبلع، متلمسش عينك بعده.", flame: "#38ff9a", add: sol(0.5, "cuso4"),
    },
    {
        id: "agno3", ar: "محلول نترات الفضة", en: "Silver nitrate 0.1M", formula: "AgNO₃", kind: "liquid", unit: "مل",
        min: 5, max: 100, step: 5, def: 20, shelf: "salts", style: "bottle", color: "#f6f6f6", hazards: ["corrosive", "oxidizer"],
        tip: "بيسيب بقع سودا على الجلد، استخدم كمية صغيرة.", add: sol(0.1, "agno3"),
    },
    {
        id: "pbno3", ar: "محلول نترات الرصاص", en: "Lead(II) nitrate 0.1M", formula: "Pb(NO₃)₂", kind: "liquid", unit: "مل",
        min: 5, max: 100, step: 5, def: 50, shelf: "salts", style: "bottle", color: "#f6f6f6", hazards: ["toxic"],
        tip: "الرصاص سام جداً: متشربش ومتلمسش، واغسل إيدك بعد التجربة.", add: sol(0.1, "pbno3"),
    },
    {
        id: "ki", ar: "محلول يوديد البوتاسيوم", en: "Potassium iodide 0.2M", formula: "KI", kind: "liquid", unit: "مل",
        min: 5, max: 100, step: 5, def: 50, shelf: "salts", style: "bottle", color: "#fbfbf2", hazards: ["irritant"],
        tip: "ملح أمان نسبياً، وبيشتغل عامل حفاز مع فوق أكسيد الهيدروجين.", flame: "#c58cff", add: sol(0.2, "ki"),
    },
    // ---- solids & metals (left wall) ----
    {
        id: "na", ar: "صوديوم (محفوظ في زيت)", en: "Sodium (under oil)", formula: "Na", kind: "solid", unit: "جم",
        min: 0.1, max: 5, step: 0.1, def: 0.3, safeMax: 0.5, shelf: "solids", style: "oiljar", color: "#d8d8cf", hazards: ["water", "flammable", "corrosive"],
        tip: "الصوديوم محفوظ في زيت علشان بيتفاعل مع رطوبة الهوا. خد حتة صغيرة جداً بالماسك ومتلمسوش بإيدك أبداً.",
        danger: "الكمية دي كبيرة! أكتر من نص جرام صوديوم مع المية ممكن يعمل انفجار. خليها حتة قد حبة العدس.",
        flame: "#ffb020", add: g(23, "na"),
    },
    {
        id: "k", ar: "بوتاسيوم (محفوظ في زيت)", en: "Potassium (under oil)", formula: "K", kind: "solid", unit: "جم",
        min: 0.1, max: 3, step: 0.1, def: 0.2, safeMax: 0.3, shelf: "solids", style: "oiljar", color: "#d4d4dc", hazards: ["water", "flammable", "corrosive"],
        tip: "البوتاسيوم أعنف من الصوديوم مع المية. حتة صغيرة جداً وابعد وشك.",
        danger: "خطر! البوتاسيوم بالكمية دي هيفرقع. المعامل الحقيقية مبتستخدمش أكتر من حبة صغيرة.",
        flame: "#c58cff", add: g(39.1, "k"),
    },
    {
        id: "mg", ar: "شريط ماغنسيوم", en: "Magnesium ribbon", formula: "Mg", kind: "solid", unit: "جم",
        min: 0.1, max: 3, step: 0.1, def: 0.3, shelf: "solids", style: "ribbon", color: "#cfd3d8", hazards: ["flammable"],
        tip: "بيولع بضوء أبيض قوي جداً. لو هتحرقه متبصش على الضوء مباشرة.", add: g(24.3, "mg"),
    },
    {
        id: "zn", ar: "حبيبات الخارصين", en: "Zinc granules", formula: "Zn", kind: "solid", unit: "جم",
        min: 0.5, max: 15, step: 0.5, def: 3, shelf: "solids", style: "jar", color: "#9aa1a8", hazards: [],
        tip: "فلز نشيط متوسط: بيطلّع هيدروجين مع الأحماض.", add: g(65.4, "zn"),
    },
    {
        id: "fe", ar: "برادة الحديد", en: "Iron filings", formula: "Fe", kind: "solid", unit: "جم",
        min: 0.5, max: 15, step: 0.5, def: 5, shelf: "solids", style: "jar", color: "#4b4b4f", hazards: [],
        tip: "الحديد أنشط من النحاس، فبيحل محله في محاليله.", add: g(55.8, "fe"),
    },
    {
        id: "nahco3", ar: "بيكربونات الصوديوم", en: "Sodium bicarbonate", formula: "NaHCO₃", kind: "solid", unit: "جم",
        min: 0.5, max: 20, step: 0.5, def: 5, shelf: "solids", style: "jar", color: "#ffffff", hazards: [],
        tip: "بيكنج صودا: مع أي حمض بتطلّع ثاني أكسيد الكربون.", flame: "#ffb020", add: g(84, "nahco3"),
    },
    {
        id: "caco3", ar: "كربونات الكالسيوم (رخام)", en: "Calcium carbonate", formula: "CaCO₃", kind: "solid", unit: "جم",
        min: 0.5, max: 20, step: 0.5, def: 5, shelf: "solids", style: "jar", color: "#efeadd", hazards: [],
        tip: "قطع رخام: بتتفاعل ببطء مع الأحماض وتطلّع CO₂.", flame: "#ff5a2a", add: g(100, "caco3"),
    },
    {
        id: "nacl", ar: "ملح الطعام", en: "Sodium chloride", formula: "NaCl", kind: "solid", unit: "جم",
        min: 0.5, max: 30, step: 0.5, def: 2, shelf: "solids", style: "jar", color: "#ffffff", hazards: [],
        tip: "ملح الطعام: بيدوب في المية، ولهبه أصفر برتقاني.", flame: "#ffb020", add: g(58.4, "nacl"),
    },
    {
        id: "cuhyd", ar: "بلورات كبريتات النحاس المائية", en: "Copper sulfate crystals", formula: "CuSO₄·5H₂O", kind: "solid", unit: "جم",
        min: 0.5, max: 20, step: 0.5, def: 5, shelf: "solids", style: "jar", color: "#2a6bff", hazards: ["toxic", "irritant"],
        tip: "بلورات زرقا فيها ماء تبلور. لو سخّنتها الميه بتطلع ولونها يبيض.", flame: "#38ff9a", add: g(249.7, "cuso4_hyd"),
    },
    // ---- bench ----
    {
        id: "water", ar: "ماء مقطر", en: "Distilled water", formula: "H₂O", kind: "liquid", unit: "مل",
        min: 5, max: 300, step: 5, def: 150, shelf: "bench", style: "washbottle", color: "#cfe6ff", hazards: [],
        tip: "ماء مقطر من غير أملاح، بنستخدمه في كل التجارب.", add: (a) => ({ water: a }),
    },
]

export const REAGENT: Record<string, Reagent> = Object.fromEntries(REAGENTS.map((r) => [r.id, r]))

// ---------------- species ----------------
type Species = { ar: string; color?: string; solid?: boolean; soluble?: boolean; molar?: number }
export const SPECIES: Record<string, Species> = {
    water: { ar: "ماء" },
    na: { ar: "صوديوم", color: "#d8d8cf", solid: true, molar: 23 },
    k: { ar: "بوتاسيوم", color: "#d4d4dc", solid: true, molar: 39.1 },
    mg: { ar: "ماغنسيوم", color: "#cfd3d8", solid: true, molar: 24.3 },
    zn: { ar: "خارصين", color: "#9aa1a8", solid: true, molar: 65.4 },
    fe: { ar: "حديد", color: "#4b4b4f", solid: true, molar: 55.8 },
    cu: { ar: "نحاس (راسب أحمر)", color: "#b5532a", solid: true, molar: 63.5 },
    nahco3: { ar: "بيكربونات صوديوم", color: "#ffffff", solid: true, soluble: true, molar: 84 },
    caco3: { ar: "كربونات كالسيوم", color: "#efeadd", solid: true, molar: 100 },
    nacl: { ar: "كلوريد صوديوم", color: "#ffffff", solid: true, soluble: true, molar: 58.4 },
    cuso4_hyd: { ar: "كبريتات نحاس مائية (زرقا)", color: "#2a6bff", solid: true, molar: 249.7 },
    cuso4_anh: { ar: "كبريتات نحاس لا مائية (بيضا)", color: "#f3f2ea", solid: true, molar: 159.6 },
    agcl: { ar: "كلوريد فضة (راسب أبيض)", color: "#f7f7f7", solid: true, molar: 143.3 },
    pbi2: { ar: "يوديد رصاص (راسب أصفر)", color: "#ffcf1a", solid: true, molar: 461 },
    hcl: { ar: "حمض هيدروكلوريك" },
    hno3: { ar: "حمض نيتريك" },
    ch3cooh: { ar: "حمض أسيتيك" },
    naoh: { ar: "هيدروكسيد صوديوم" },
    koh: { ar: "هيدروكسيد بوتاسيوم" },
    h2o2: { ar: "فوق أكسيد هيدروجين" },
    soap: { ar: "صابون" },
    phenol: { ar: "فينولفثالين" },
    cuso4: { ar: "كبريتات نحاس (ذائبة)" },
    agno3: { ar: "نترات فضة" },
    pbno3: { ar: "نترات رصاص" },
    ki: { ar: "يوديد بوتاسيوم" },
    kno3: { ar: "نترات بوتاسيوم" },
    nano3: { ar: "نترات صوديوم" },
    pbi2aq: { ar: "يوديد رصاص (ذائب بالحرارة)" },
    feso4: { ar: "كبريتات حديد II (خضرا)" },
    fecl2: { ar: "كلوريد حديد II" },
    znso4: { ar: "كبريتات خارصين" },
    zncl2: { ar: "كلوريد خارصين" },
    mgcl2: { ar: "كلوريد ماغنسيوم" },
    mgso4: { ar: "كبريتات ماغنسيوم" },
    cacl2: { ar: "كلوريد كالسيوم" },
    naac: { ar: "أسيتات صوديوم" },
    kcl: { ar: "كلوريد بوتاسيوم" },
}

// ---------------- reactions ----------------
type Reaction = {
    id: string
    ar: string
    eq: string
    explain: string
    reactants: Record<string, number>
    products: Record<string, number>
    gas?: { h2?: number; o2?: number; co2?: number }
    k: number
    minRate: number
    heat?: number // J per extent (positive = exothermic)
    needsWater?: boolean
    dry?: boolean
    minTemp?: number
    maxTemp?: number
    catalyst?: string
    flame?: string
    pops?: boolean
    ppt?: string
}

const W = 0.018 // mL of water per mmol

export const REACTIONS: Reaction[] = [
    {
        id: "na_water", ar: "الصوديوم مع الماء", eq: "2Na + 2H₂O → 2NaOH + H₂↑",
        explain: "الصوديوم بيجري على سطح المية ويطلّع هيدروجين، والحرارة بتولّع الغاز بلهب أصفر. المحلول بقى قاعدي (NaOH).",
        reactants: { na: 2, water: 2 * W }, products: { naoh: 2 }, gas: { h2: 1 }, k: 0.22, minRate: 0.6, heat: 368, needsWater: true, flame: "#ffae2a", pops: true,
    },
    {
        id: "k_water", ar: "البوتاسيوم مع الماء", eq: "2K + 2H₂O → 2KOH + H₂↑",
        explain: "البوتاسيوم أنشط من الصوديوم، فالتفاعل أسرع والهيدروجين بيولع بلهب بنفسجي.",
        reactants: { k: 2, water: 2 * W }, products: { koh: 2 }, gas: { h2: 1 }, k: 0.45, minRate: 0.8, heat: 392, needsWater: true, flame: "#c38bff", pops: true,
    },
    {
        id: "na_acid", ar: "الصوديوم مع الحمض", eq: "2Na + 2HCl → 2NaCl + H₂↑",
        explain: "تفاعل عنيف جداً! الصوديوم مع الحمض أخطر من المية. متكررهاش في الحقيقة.",
        reactants: { na: 2, hcl: 2 }, products: { nacl: 2 }, gas: { h2: 1 }, k: 0.6, minRate: 1, heat: 500, needsWater: true, flame: "#ffae2a", pops: true,
    },
    {
        id: "mg_hcl", ar: "الماغنسيوم مع الحمض", eq: "Mg + 2HCl → MgCl₂ + H₂↑",
        explain: "الماغنسيوم نشيط، فبيفور بسرعة ويطلّع هيدروجين، والبيكر بيسخن.",
        reactants: { mg: 1, hcl: 2 }, products: { mgcl2: 1 }, gas: { h2: 1 }, k: 0.3, minRate: 0.3, heat: 460, needsWater: true,
    },
    {
        id: "zn_hcl", ar: "الخارصين مع الحمض", eq: "Zn + 2HCl → ZnCl₂ + H₂↑",
        explain: "فقاعات الهيدروجين بتطلع من على حبيبات الخارصين. قرّب عود مشتعل هتسمع فرقعة.",
        reactants: { zn: 1, hcl: 2 }, products: { zncl2: 1 }, gas: { h2: 1 }, k: 0.08, minRate: 0.12, heat: 150, needsWater: true,
    },
    {
        id: "fe_hcl", ar: "الحديد مع الحمض", eq: "Fe + 2HCl → FeCl₂ + H₂↑",
        explain: "الحديد أقل نشاط من الخارصين فالفقاعات أبطأ، والمحلول بيخضرّ شوية.",
        reactants: { fe: 1, hcl: 2 }, products: { fecl2: 1 }, gas: { h2: 1 }, k: 0.025, minRate: 0.05, heat: 90, needsWater: true,
    },
    {
        id: "mg_ac", ar: "الماغنسيوم مع الخل", eq: "Mg + 2CH₃COOH → Mg(CH₃COO)₂ + H₂↑",
        explain: "حتى الحمض الضعيف بيتفاعل مع الماغنسيوم بس أبطأ.",
        reactants: { mg: 1, ch3cooh: 2 }, products: {}, gas: { h2: 1 }, k: 0.06, minRate: 0.08, heat: 200, needsWater: true,
    },
    {
        id: "fe_cu", ar: "إحلال الحديد محل النحاس", eq: "Fe + CuSO₄ → FeSO₄ + Cu↓",
        explain: "الحديد أنشط من النحاس فبيطرده من المحلول: طبقة نحاس حمرا بتترسب، واللون الأزرق بيتحول لأخضر باهت.",
        reactants: { fe: 1, cuso4: 1 }, products: { feso4: 1, cu: 1 }, k: 0.05, minRate: 0.06, heat: 150, needsWater: true,
    },
    {
        id: "zn_cu", ar: "إحلال الخارصين محل النحاس", eq: "Zn + CuSO₄ → ZnSO₄ + Cu↓",
        explain: "الخارصين بيطرد النحاس، المحلول بيفقد لونه الأزرق والنحاس الأحمر بيترسب.",
        reactants: { zn: 1, cuso4: 1 }, products: { znso4: 1, cu: 1 }, k: 0.07, minRate: 0.08, heat: 217, needsWater: true,
    },
    {
        id: "mg_cu", ar: "إحلال الماغنسيوم محل النحاس", eq: "Mg + CuSO₄ → MgSO₄ + Cu↓",
        explain: "الماغنسيوم نشيط جداً فبيطرد النحاس بسرعة.",
        reactants: { mg: 1, cuso4: 1 }, products: { mgso4: 1, cu: 1 }, k: 0.2, minRate: 0.2, heat: 300, needsWater: true,
    },
    {
        id: "bicarb_hcl", ar: "البيكربونات مع الحمض", eq: "NaHCO₃ + HCl → NaCl + H₂O + CO₂↑",
        explain: "فوران شديد من غاز ثاني أكسيد الكربون. CO₂ بيطفي العود المشتعل.",
        reactants: { nahco3: 1, hcl: 1 }, products: { nacl: 1, water: W }, gas: { co2: 1 }, k: 1.2, minRate: 2, heat: -12, needsWater: true,
    },
    {
        id: "bicarb_ac", ar: "البيكربونات مع الخل", eq: "NaHCO₃ + CH₃COOH → CH₃COONa + H₂O + CO₂↑",
        explain: "ده \"البركان\": غاز CO₂ بيعمل فوران ورغوة. التفاعل ماص للحرارة فالبيكر بيبرد شوية.",
        reactants: { nahco3: 1, ch3cooh: 1 }, products: { naac: 1, water: W }, gas: { co2: 1 }, k: 0.8, minRate: 1.5, heat: -20, needsWater: true,
    },
    {
        id: "caco3_hcl", ar: "الرخام مع الحمض", eq: "CaCO₃ + 2HCl → CaCl₂ + H₂O + CO₂↑",
        explain: "الرخام بيفور ببطء ويطلّع CO₂. ده سبب تآكل التماثيل بالمطر الحمضي.",
        reactants: { caco3: 1, hcl: 2 }, products: { cacl2: 1, water: W }, gas: { co2: 1 }, k: 0.12, minRate: 0.2, heat: 15, needsWater: true,
    },
    {
        id: "caco3_ac", ar: "الرخام مع الخل", eq: "CaCO₃ + 2CH₃COOH → Ca(CH₃COO)₂ + H₂O + CO₂↑",
        explain: "حمض ضعيف، ففقاعات CO₂ بطيئة.",
        reactants: { caco3: 1, ch3cooh: 2 }, products: { water: W }, gas: { co2: 1 }, k: 0.03, minRate: 0.04, needsWater: true,
    },
    {
        id: "neut", ar: "التعادل", eq: "HCl + NaOH → NaCl + H₂O",
        explain: "الحمض والقاعدة عادلوا بعض وطلع ملح ومية وحرارة. لو فيه فينولفثالين، اللون الوردي بيختفي لما القاعدة تخلص.",
        reactants: { hcl: 1, naoh: 1 }, products: { nacl: 1, water: W }, k: 20, minRate: 40, heat: 57, needsWater: true,
    },
    {
        id: "neut_k", ar: "التعادل", eq: "HCl + KOH → KCl + H₂O",
        explain: "حمض + قاعدة ← ملح + ماء.",
        reactants: { hcl: 1, koh: 1 }, products: { kcl: 1, water: W }, k: 20, minRate: 40, heat: 57, needsWater: true,
    },
    {
        id: "neut_ac", ar: "تعادل حمض ضعيف", eq: "CH₃COOH + NaOH → CH₃COONa + H₂O",
        explain: "الخل اتعادل مع القاعدة.",
        reactants: { ch3cooh: 1, naoh: 1 }, products: { naac: 1, water: W }, k: 20, minRate: 40, heat: 56, needsWater: true,
    },
    {
        id: "neut_ack", ar: "تعادل حمض ضعيف", eq: "CH₃COOH + KOH → CH₃COOK + H₂O",
        explain: "الخل اتعادل مع القاعدة.",
        reactants: { ch3cooh: 1, koh: 1 }, products: { water: W }, k: 20, minRate: 40, heat: 56, needsWater: true,
    },
    {
        id: "agcl", ar: "ترسيب كلوريد الفضة", eq: "AgNO₃ + NaCl → AgCl↓ + NaNO₃",
        explain: "راسب أبيض زي اللبن فوراً: ده كشف أيون الكلوريد.",
        reactants: { agno3: 1, nacl: 1 }, products: { agcl: 1, nano3: 1 }, k: 20, minRate: 30, needsWater: true, ppt: "#f7f7f7",
    },
    {
        id: "agcl_hcl", ar: "ترسيب كلوريد الفضة", eq: "AgNO₃ + HCl → AgCl↓ + HNO₃",
        explain: "أيون الكلوريد في الحمض عمل راسب أبيض مع الفضة.",
        reactants: { agno3: 1, hcl: 1 }, products: { agcl: 1, hno3: 1 }, k: 20, minRate: 30, needsWater: true, ppt: "#f7f7f7",
    },
    {
        id: "pbi2", ar: "ترسيب يوديد الرصاص", eq: "Pb(NO₃)₂ + 2KI → PbI₂↓ + 2KNO₃",
        explain: "راسب أصفر فاقع. سخّنه لحد ما يدوب وبعدين سيبه يبرد وشوف \"المطر الذهبي\".",
        reactants: { pbno3: 1, ki: 2 }, products: { pbi2: 1, kno3: 2 }, k: 20, minRate: 20, needsWater: true, ppt: "#ffcf1a",
    },
    {
        id: "pbi2_dis", ar: "ذوبان يوديد الرصاص بالحرارة", eq: "PbI₂(s) → PbI₂(aq)",
        explain: "الحرارة زوّدت الذوبانية فالراسب الأصفر داب والمحلول بقى رايق. شيله من على النار وسيبه يبرد.",
        reactants: { pbi2: 1 }, products: { pbi2aq: 1 }, k: 0.15, minRate: 0.05, needsWater: true, minTemp: 85,
    },
    {
        id: "pbi2_rain", ar: "المطر الذهبي", eq: "PbI₂(aq) → PbI₂(s) ✨",
        explain: "مع البرودة الذوبانية قلّت فيوديد الرصاص اتبلور تاني على شكل رقايق ذهبية لامعة بتنزل زي المطر.",
        reactants: { pbi2aq: 1 }, products: { pbi2: 1 }, k: 0.08, minRate: 0.03, needsWater: true, maxTemp: 62,
    },
    {
        id: "h2o2_ki", ar: "تحلل فوق أكسيد الهيدروجين", eq: "2H₂O₂ —KI→ 2H₂O + O₂↑",
        explain: "يوديد البوتاسيوم عامل حفاز سرّع تحلل H₂O₂ لأكسجين. مع الصابون الغاز بيتحبس ويعمل \"معجون الفيل\". العود المتوهج بيولع تاني في الأكسجين.",
        reactants: { h2o2: 2 }, products: { water: 2 * W }, gas: { o2: 1 }, k: 0.35, minRate: 0.6, heat: 196, needsWater: true, catalyst: "ki",
    },
    {
        id: "cuhyd_dis", ar: "ذوبان كبريتات النحاس", eq: "CuSO₄·5H₂O → Cu²⁺ + SO₄²⁻ (أزرق)",
        explain: "البلورات دابت وعملت محلول أزرق.",
        reactants: { cuso4_hyd: 1 }, products: { cuso4: 1, water: 5 * W }, k: 0.3, minRate: 0.4, needsWater: true,
    },
    {
        id: "cuhyd_heat", ar: "تسخين كبريتات النحاس المائية", eq: "CuSO₄·5H₂O —حرارة→ CuSO₄ + 5H₂O↑",
        explain: "ماء التبلور اتبخر فاللون الأزرق اختفى وبقى مسحوق أبيض (كبريتات نحاس لا مائية). سيبه يبرد وزوّد نقط مية.",
        reactants: { cuso4_hyd: 1 }, products: { cuso4_anh: 1 }, k: 0.06, minRate: 0.03, dry: true, minTemp: 110,
    },
    {
        id: "cuanh_water", ar: "إماهة كبريتات النحاس", eq: "CuSO₄ + 5H₂O → CuSO₄·5H₂O + حرارة",
        explain: "المسحوق الأبيض رجع أزرق لما المية رجعت، وطلعت حرارة. ده كشف عن وجود الماء.",
        reactants: { cuso4_anh: 1, water: 5 * W }, products: { cuso4_hyd: 1 }, k: 0.5, minRate: 0.5, heat: 78, needsWater: true,
    },
    {
        id: "cu_cryst", ar: "تبلور كبريتات النحاس", eq: "Cu²⁺ + SO₄²⁻ → CuSO₄·5H₂O",
        explain: "المية اتبخرت والبلورات الزرقا ظهرت تاني.",
        reactants: { cuso4: 1 }, products: { cuso4_hyd: 1 }, k: 2, minRate: 2, dry: true,
    },
]

// ---------------- experiments (guide) ----------------
export type Snap = {
    goggles: boolean
    held: string | null
    beakerAt: "mat" | "burner" | "hand"
    burnerOn: boolean
    sim: LabSim
    flags: Set<string>
}
export type Step = { ar: string; done: (s: Snap) => boolean }
export type Experiment = { id: string; ar: string; icon: string; intro: string; steps: Step[] }

const has = (s: Snap, sp: string, min = 0.01) => (s.sim.c[sp] ?? 0) > min
const started = (s: Snap, id: string) => s.sim.started.has(id)

export const EXPERIMENTS: Experiment[] = [
    {
        id: "free", ar: "تجربة حرة", icon: "🧪", intro: "المعمل كله تحت إيدك. جرّب أي خلطة وأنا هقولك اللي بيحصل ونبهك لو فيه خطر.",
        steps: [],
    },
    {
        id: "na", ar: "الصوديوم والماء", icon: "💥", intro: "هنشوف ليه الصوديوم بيتحفظ في زيت.",
        steps: [
            { ar: "البس نضارة الأمان (على الترابيزة)", done: (s) => s.goggles },
            { ar: "حط حوالي 150 مل ماء مقطر في البيكر", done: (s) => (s.sim.c.water ?? 0) >= 80 || started(s, "na_water") },
            { ar: "هات الصوديوم من رف المواد الصلبة (الحيطة الشمال)", done: (s) => s.held === "na" || started(s, "na_water") },
            { ar: "ضيف حتة صغيرة (0.2 – 0.5 جم) للمية", done: (s) => started(s, "na_water") },
            { ar: "لما يخلص، ضيف 3 نقط فينولفثالين", done: (s) => has(s, "phenol") && s.flags.has("pink") },
        ],
    },
    {
        id: "h2", ar: "الهيدروجين واختبار الفرقعة", icon: "🔥", intro: "هنحضّر غاز الهيدروجين ونكشف عنه بعود مشتعل.",
        steps: [
            { ar: "البس نضارة الأمان", done: (s) => s.goggles },
            { ar: "حط 50 مل حمض هيدروكلوريك مخفف في البيكر", done: (s) => has(s, "hcl", 5) || started(s, "zn_hcl") },
            { ar: "ضيف 3 جم حبيبات خارصين", done: (s) => started(s, "zn_hcl") },
            { ar: "ولّع البنزن (دوس على الموقد)", done: (s) => s.burnerOn || s.flags.has("splint_lit") },
            { ar: "خد عود خشب وولّعه من اللهب", done: (s) => s.flags.has("splint_lit") },
            { ar: "قرّب العود المشتعل من البيكر", done: (s) => s.flags.has("test_h2") },
        ],
    },
    {
        id: "neut", ar: "التعادل والدليل", icon: "🎨", intro: "هنشوف الدليل بيغير لونه إزاي لما القاعدة تتعادل.",
        steps: [
            { ar: "البس نضارة الأمان", done: (s) => s.goggles },
            { ar: "حط 30 مل هيدروكسيد صوديوم في البيكر", done: (s) => has(s, "naoh", 5) || s.flags.has("neutral") },
            { ar: "ضيف 3 نقط فينولفثالين (هيقلب وردي)", done: (s) => s.flags.has("pink") || s.flags.has("neutral") },
            { ar: "ضيف حمض هيدروكلوريك بالتدريج (10 مل كل مرة) لحد ما الوردي يختفي", done: (s) => s.flags.has("neutral") },
        ],
    },
    {
        id: "volcano", ar: "البركان (CO₂)", icon: "🌋", intro: "بيكربونات + حمض = فوران ثاني أكسيد الكربون.",
        steps: [
            { ar: "حط 80 مل خل في البيكر", done: (s) => has(s, "ch3cooh", 5) || started(s, "bicarb_ac") },
            { ar: "ضيف كمان 5 مل صابون علشان الرغوة (اختياري)", done: (s) => has(s, "soap") || started(s, "bicarb_ac") },
            { ar: "ضيف 5 جم بيكربونات صوديوم", done: (s) => started(s, "bicarb_ac") || started(s, "bicarb_hcl") },
            { ar: "ولّع عود وقرّبه من البيكر: هينطفي", done: (s) => s.flags.has("test_co2") },
        ],
    },
    {
        id: "displace", ar: "الحديد وكبريتات النحاس", icon: "🔩", intro: "تفاعل إحلال بسيط: مين أنشط؟",
        steps: [
            { ar: "حط 100 مل محلول كبريتات النحاس (أزرق)", done: (s) => has(s, "cuso4", 10) || started(s, "fe_cu") },
            { ar: "ضيف 5 جم برادة حديد", done: (s) => started(s, "fe_cu") },
            { ar: "استنى ولاحظ: نحاس أحمر يترسب واللون يتغير (سرّع بالتسخين)", done: (s) => (s.sim.c.cu ?? 0) > 20 },
        ],
    },
    {
        id: "rain", ar: "المطر الذهبي", icon: "✨", intro: "راسب أصفر بيدوب بالحرارة ويتبلور تاني ذهبي.",
        steps: [
            { ar: "البس النضارة (الرصاص سام)", done: (s) => s.goggles },
            { ar: "حط 50 مل نترات الرصاص", done: (s) => has(s, "pbno3", 1) || started(s, "pbi2") },
            { ar: "ضيف 50 مل يوديد البوتاسيوم → راسب أصفر", done: (s) => started(s, "pbi2") },
            { ar: "شيل البيكر وحطه على حامل البنزن وولّع النار", done: (s) => started(s, "pbi2_dis") },
            { ar: "لما الأصفر يختفي، رجّع البيكر على الترابيزة وسيبه يبرد", done: (s) => started(s, "pbi2_rain") },
        ],
    },
    {
        id: "cuheat", ar: "تسخين كبريتات النحاس", icon: "💎", intro: "ماء التبلور: أزرق ← أبيض ← أزرق.",
        steps: [
            { ar: "حط 5 جم بلورات كبريتات النحاس في بيكر فاضي", done: (s) => has(s, "cuso4_hyd") || has(s, "cuso4_anh") },
            { ar: "حط البيكر على حامل البنزن وولّع", done: (s) => started(s, "cuhyd_heat") },
            { ar: "استنى لحد ما يبيض خالص", done: (s) => has(s, "cuso4_anh", 5) && !has(s, "cuso4_hyd", 1) },
            { ar: "طفّي النار وضيف 5 مل مية: هيرجع أزرق ويسخن", done: (s) => started(s, "cuanh_water") },
        ],
    },
    {
        id: "mg", ar: "حرق الماغنسيوم", icon: "⚡", intro: "الماغنسيوم بيحترق بضوء أبيض ساطع.",
        steps: [
            { ar: "البس النضارة", done: (s) => s.goggles },
            { ar: "ولّع البنزن", done: (s) => s.burnerOn || s.flags.has("mg_burn") },
            { ar: "هات شريط الماغنسيوم", done: (s) => s.held === "mg" || s.flags.has("mg_burn") },
            { ar: "دخّله في اللهب (اضغط على الموقد وانت شايله)", done: (s) => s.flags.has("mg_burn") },
        ],
    },
    {
        id: "flame", ar: "كشف اللهب", icon: "🌈", intro: "كل فلز بيدي لهب لونه مميز.",
        steps: [
            { ar: "ولّع البنزن", done: (s) => s.burnerOn || s.flags.has("flame:nacl") },
            { ar: "هات ملح الطعام ودخّله في اللهب (أصفر)", done: (s) => s.flags.has("flame:nacl") || s.flags.has("flame:na") },
            { ar: "جرّب بلورات كبريتات النحاس (أخضر مزرق)", done: (s) => s.flags.has("flame:cuhyd") || s.flags.has("flame:cuso4") },
            { ar: "جرّب يوديد البوتاسيوم (بنفسجي)", done: (s) => s.flags.has("flame:ki") },
            { ar: "جرّب الرخام (أحمر برتقاني)", done: (s) => s.flags.has("flame:caco3") },
        ],
    },
    {
        id: "elephant", ar: "معجون الفيل", icon: "🐘", intro: "تحلل H₂O₂ بعامل حفاز مع صابون.",
        steps: [
            { ar: "البس النضارة", done: (s) => s.goggles },
            { ar: "حط 50 مل فوق أكسيد الهيدروجين", done: (s) => has(s, "h2o2", 10) || started(s, "h2o2_ki") },
            { ar: "ضيف 10 مل صابون", done: (s) => has(s, "soap") },
            { ar: "ضيف 20 مل يوديد البوتاسيوم وابعد!", done: (s) => started(s, "h2o2_ki") },
            { ar: "ولّع عود وطفّيه (يبقى متوهج) وقرّبه: هيولع تاني بالأكسجين", done: (s) => s.flags.has("test_o2") },
        ],
    },
]

// ---------------- simulation ----------------
export type SimEvent =
    | { type: "reaction"; id: string }
    | { type: "pop" }
    | { type: "explosion"; metal: string }
    | { type: "boil" }
    | { type: "overflow" }
    | { type: "pink" }
    | { type: "neutral" }
    | { type: "dry" }

export const CAPACITY = 500
const AMBIENT = 25

export class LabSim {
    c: Record<string, number> = {}
    temp = AMBIENT
    gas = { h2: 0, o2: 0, co2: 0 }
    fx = { bubbles: 0, foam: 0, flame: 0, flameColor: "#ffae2a", steam: 0, rain: 0, cloud: 0, cloudColor: "#ffffff", explosion: 0, spill: 0 }
    started = new Set<string>()
    active = new Set<string>()
    private wasPink = false
    private boiled = false

    get water() {
        return this.c.water ?? 0
    }

    volume() {
        return this.water + (this.c.soap ?? 0)
    }

    isEmpty() {
        return Object.values(this.c).every((v) => v < 1e-3)
    }

    empty() {
        this.c = {}
        this.temp = AMBIENT
        this.gas = { h2: 0, o2: 0, co2: 0 }
        this.fx.foam = 0
        this.fx.cloud = 0
        this.fx.rain = 0
        this.fx.bubbles = 0
        this.fx.flame = 0
        this.active.clear()
        this.wasPink = false
        this.boiled = false
    }

    add(reagentId: string, amt: number): SimEvent[] {
        const r = REAGENT[reagentId]
        if (!r) return []
        const add = r.add(amt)
        const ev: SimEvent[] = []
        // temperature mixing: new material arrives at room temperature
        const before = this.volume() + 10
        const addVol = (add.water ?? 0) + (add.soap ?? 0)
        this.temp = (this.temp * before + AMBIENT * addVol) / (before + addVol)
        for (const [sp, v] of Object.entries(add)) this.c[sp] = (this.c[sp] ?? 0) + v
        if (this.volume() > CAPACITY) {
            const f = CAPACITY / this.volume()
            for (const sp of Object.keys(this.c)) if (!SPECIES[sp]?.solid) this.c[sp] *= f
            this.fx.spill = 1
            ev.push({ type: "overflow" })
        }
        ev.push(...this.checkExplosion())
        return ev
    }

    private checkExplosion(): SimEvent[] {
        if (this.water < 5) return []
        const na = this.c.na ?? 0
        const k = this.c.k ?? 0
        if (na > 65 || k > 20) {
            const metal = k > 20 ? "k" : "na"
            this.empty()
            this.fx.explosion = 1
            this.fx.spill = 1
            return [{ type: "explosion", metal }]
        }
        return []
    }

    /** excess strong base in mol/L (negative = excess strong acid) */
    private excess() {
        const v = Math.max(this.water, 1) / 1000
        const base = (this.c.naoh ?? 0) + (this.c.koh ?? 0)
        const acid = (this.c.hcl ?? 0) + (this.c.hno3 ?? 0)
        return (base - acid) / 1000 / v
    }

    pH(): number | null {
        if (this.water < 1) return null
        const ex = this.excess()
        if (ex > 1e-6) return Math.min(14, 14 + Math.log10(ex))
        if (ex < -1e-6) return Math.max(0, -Math.log10(-ex))
        const ac = (this.c.ch3cooh ?? 0) / this.water
        if (ac > 1e-4) return Math.max(2.4, 0.5 * (4.76 - Math.log10(ac)))
        if ((this.c.nahco3 ?? 0) > 0.5) return 8.3
        return 7
    }

    isPink() {
        return (this.c.phenol ?? 0) > 0.5 && (this.pH() ?? 7) > 8.2
    }

    /** liquid tint */
    liquid(): { color: [number, number, number]; opacity: number } {
        let col: [number, number, number] = [0.62, 0.8, 1]
        let maxW = 0
        const v = Math.max(this.water, 1)
        const mix = (t: [number, number, number], w: number) => {
            w = Math.max(0, Math.min(1, w))
            col = [col[0] + (t[0] - col[0]) * w, col[1] + (t[1] - col[1]) * w, col[2] + (t[2] - col[2]) * w]
            maxW = Math.max(maxW, w)
        }
        mix([0.08, 0.38, 1], (this.c.cuso4 ?? 0) / v / 0.25)
        mix([0.6, 0.82, 0.5], ((this.c.feso4 ?? 0) + (this.c.fecl2 ?? 0)) / v / 0.35)
        mix([1, 0.96, 0.85], (this.c.ch3cooh ?? 0) / v / 4)
        mix([0.55, 0.85, 1], (this.c.soap ?? 0) / v / 0.2)
        if (this.isPink()) mix([1, 0.15, 0.62], 0.35 + Math.min(0.6, this.excess() / 0.05))
        if (this.fx.cloud > 0.02) {
            const hex = this.fx.cloudColor
            const rgb: [number, number, number] = [parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255]
            mix(rgb, this.fx.cloud)
            maxW = Math.max(maxW, this.fx.cloud * 1.4)
        }
        return { color: col, opacity: Math.min(0.92, 0.45 + maxW * 0.5) }
    }

    /** solid pieces to draw: [species, grams] */
    solids(): { id: string; grams: number; color: string }[] {
        const out: { id: string; grams: number; color: string }[] = []
        for (const [sp, v] of Object.entries(this.c)) {
            const s = SPECIES[sp]
            if (!s?.solid || v < 0.05) continue
            if (s.soluble && this.water > 0.5) continue
            const grams = (v * (s.molar ?? 50)) / 1000
            let color = s.color ?? "#ffffff"
            if (sp === "fe" || sp === "zn") {
                const cu = this.c.cu ?? 0
                if (cu > 0.5) color = blendHex(color, "#b5532a", Math.min(0.85, cu / (cu + v)))
            }
            out.push({ id: sp, grams, color })
        }
        return out
    }

    step(dt: number, heating: boolean): SimEvent[] {
        const ev: SimEvent[] = []
        const c = this.c
        const mass = this.water + 15
        let bubbleRate = 0
        let flameRate = 0
        let foamRate = 0
        this.active.clear()

        for (const r of REACTIONS) {
            if (r.needsWater && this.water <= 0.5) continue
            if (r.dry && this.water > 0.5) continue
            if (r.minTemp !== undefined && this.temp < r.minTemp) continue
            if (r.maxTemp !== undefined && this.temp > r.maxTemp) continue
            if (r.catalyst && (c[r.catalyst] ?? 0) < 0.05) continue
            let limit = Infinity
            for (const [sp, coef] of Object.entries(r.reactants)) limit = Math.min(limit, (c[sp] ?? 0) / coef)
            if (!(limit > 1e-4)) continue
            const tf = 1 + Math.max(0, this.temp - AMBIENT) / 25
            const rate = Math.max(r.minRate, r.k * limit) * tf
            const ext = Math.min(limit, rate * dt)
            for (const [sp, coef] of Object.entries(r.reactants)) c[sp] = Math.max(0, (c[sp] ?? 0) - coef * ext)
            for (const [sp, coef] of Object.entries(r.products)) c[sp] = (c[sp] ?? 0) + coef * ext
            if (r.heat) this.temp += (r.heat * ext) / (4.18 * mass)
            if (r.gas) {
                const tot = (r.gas.h2 ?? 0) + (r.gas.o2 ?? 0) + (r.gas.co2 ?? 0)
                this.gas.h2 += (r.gas.h2 ?? 0) * ext
                this.gas.o2 += (r.gas.o2 ?? 0) * ext
                this.gas.co2 += (r.gas.co2 ?? 0) * ext
                bubbleRate += (tot * ext) / dt
                if (r.id === "h2o2_ki" && (c.soap ?? 0) > 0.5) foamRate += (ext / dt) * Math.min(2, (c.soap ?? 0) / 5)
                if ((r.id === "bicarb_ac" || r.id === "bicarb_hcl") && (c.soap ?? 0) > 0.5) foamRate += (ext / dt) * 0.25
            }
            if (r.flame) {
                flameRate += ext / dt
                this.fx.flameColor = r.flame
                if (r.pops && Math.random() < dt * 2.2) ev.push({ type: "pop" })
            }
            if (r.ppt) {
                this.fx.cloud = Math.min(1, this.fx.cloud + (ext * 30) / Math.max(this.water, 10))
                this.fx.cloudColor = r.ppt
            }
            if (r.id === "pbi2_rain") this.fx.rain = Math.min(1, this.fx.rain + dt * 2)
            this.active.add(r.id)
            if (!this.started.has(r.id)) {
                this.started.add(r.id)
                ev.push({ type: "reaction", id: r.id })
            }
        }
        ev.push(...this.checkExplosion())

        // heating / cooling
        if (heating) this.temp += (420 * dt) / mass
        this.temp += (AMBIENT - this.temp) * (heating ? 0.004 : 0.025) * dt * 3
        if (this.water > 0.5 && this.temp >= 100) {
            this.temp = 100
            if (heating) {
                this.c.water = Math.max(0, this.water - 1.1 * dt)
                this.fx.steam = Math.min(1, this.fx.steam + dt)
                bubbleRate += 6
                if (!this.boiled) {
                    this.boiled = true
                    ev.push({ type: "boil" })
                }
                if (this.c.water <= 0.5) ev.push({ type: "dry" })
            }
        }
        if (this.water <= 0.5) this.temp = Math.min(this.temp, 320)
        if (this.temp > 70 && this.water > 0.5) this.fx.steam = Math.min(1, this.fx.steam + dt * (this.temp - 70) / 60)
        this.fx.steam = Math.max(0, this.fx.steam - dt * 0.4)

        // smooth visual intensities
        const ease = (cur: number, target: number, k: number) => cur + (target - cur) * Math.min(1, k * dt)
        this.fx.bubbles = ease(this.fx.bubbles, Math.min(1, bubbleRate / 8), 3)
        this.fx.flame = ease(this.fx.flame, Math.min(1, flameRate / 1.2), 6)
        const foamCap = (c.soap ?? 0) > 0.5 ? 3 : 0.4
        this.fx.foam = Math.min(foamCap, this.fx.foam + foamRate * dt * 0.08) * (1 - dt * 0.015)
        if (this.fx.foam < 0.002) this.fx.foam = 0
        this.fx.cloud = Math.max(0, this.fx.cloud - dt * 0.02)
        this.fx.rain = Math.max(0, this.fx.rain - dt * 0.12)
        this.fx.explosion = Math.max(0, this.fx.explosion - dt * 0.9)
        this.fx.spill = Math.max(0, this.fx.spill - dt * 0.05)
        const gd = Math.exp(-0.06 * dt)
        this.gas.h2 *= gd
        this.gas.o2 *= gd
        this.gas.co2 *= gd

        const pink = this.isPink()
        if (pink && !this.wasPink) ev.push({ type: "pink" })
        if (!pink && this.wasPink && (this.c.phenol ?? 0) > 0.5) ev.push({ type: "neutral" })
        this.wasPink = pink
        return ev
    }
}

export function blendHex(a: string, b: string, t: number) {
    const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16))
    const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16))
    return "#" + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, "0")).join("")
}

export function reactionById(id: string) {
    return REACTIONS.find((r) => r.id === id)
}
