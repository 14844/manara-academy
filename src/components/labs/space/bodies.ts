/**
 * Solar-system data + small astronomy helpers for the Space lab.
 * Physical facts are real values. Visual radius/distance are NOT to scale (so everything is visible).
 * Orbits: circular, real periods, mean longitudes at J2000 -> planet positions are close to the real ones "today".
 */

export type BodyId =
    | "sun" | "mercury" | "venus" | "earth" | "moon" | "mars" | "jupiter" | "saturn" | "uranus" | "neptune"

export interface Layer {
    ar: string
    en: string
    /** outer radius as a fraction of the body's radius */
    r: number
    color: string
    descAr: string
    descEn: string
}

export interface Body {
    id: BodyId
    ar: string
    en: string
    tex: string
    /** chip / orbit colour */
    color: string
    /** visual radius & distance (scene units) */
    radius: number
    dist: number
    /** real values */
    au: number
    periodDays: number
    /** mean longitude at J2000, degrees */
    l0: number
    /** sidereal rotation in hours (negative = retrograde) */
    rotHours: number
    tiltDeg: number
    atmo?: { color: string; strength: number }
    facts: {
        diameterKm: number
        massEarth: number
        gravity: number
        tempC: string
        moons: number
    }
    blurbAr: string
    blurbEn: string
    layers: Layer[]
}

const crust = (color: string): Layer => ({
    ar: "القشرة", en: "Crust", r: 1, color,
    descAr: "الطبقة الصخرية الخارجية اللي بنشوفها.", descEn: "The outer rocky shell we can see.",
})

export const BODIES: Body[] = [
    {
        id: "sun", ar: "الشمس", en: "Sun", tex: "/textures/planets/sun.jpg", color: "#ffb02e",
        radius: 5, dist: 0, au: 0, periodDays: 1, l0: 0, rotHours: 609.1, tiltDeg: 7.25,
        facts: { diameterKm: 1392700, massEarth: 333000, gravity: 274, tempC: "5,500", moons: 0 },
        blurbAr: "نجم متوسط الحجم في مركز المجموعة الشمسية، وفيه 99.8% من كتلتها كلها.",
        blurbEn: "An average star at the centre of the solar system, holding 99.8% of its mass.",
        layers: [
            { ar: "الفوتوسفير", en: "Photosphere", r: 1, color: "#ff7a1a", descAr: "السطح المنير اللي بيطلع منه الضوء.", descEn: "The glowing surface that emits light." },
            { ar: "منطقة الحمل", en: "Convective zone", r: 0.98, color: "#ff9a3c", descAr: "الغاز السخن بيطلع لفوق والبارد بينزل.", descEn: "Hot gas rises, cooler gas sinks." },
            { ar: "منطقة الإشعاع", en: "Radiative zone", r: 0.7, color: "#ffc04d", descAr: "الطاقة بتنتقل على شكل إشعاع ببطء شديد.", descEn: "Energy travels outward as radiation, very slowly." },
            { ar: "اللب", en: "Core", r: 0.25, color: "#fff3b0", descAr: "الاندماج النووي: هيدروجين بيتحول هيليوم عند 15 مليون درجة.", descEn: "Nuclear fusion: hydrogen becomes helium at 15 million °C." },
        ],
    },
    {
        id: "mercury", ar: "عطارد", en: "Mercury", tex: "/textures/planets/mercury.jpg", color: "#b8b0a6",
        radius: 0.45, dist: 10, au: 0.387, periodDays: 87.97, l0: 252.25, rotHours: 1407.6, tiltDeg: 0.03,
        facts: { diameterKm: 4879, massEarth: 0.055, gravity: 3.7, tempC: "-173 → 427", moons: 0 },
        blurbAr: "أصغر كوكب وأقربهم للشمس. ملوش غلاف جوي تقريباً، فبيسخن جداً بالنهار ويتلج بالليل.",
        blurbEn: "The smallest planet and closest to the Sun. Almost no atmosphere, so it is scorching by day and freezing at night.",
        layers: [
            crust("#8f8a84"),
            { ar: "الوشاح", en: "Mantle", r: 0.97, color: "#b07a4a", descAr: "صخور سيليكاتية رفيعة نسبياً.", descEn: "A relatively thin silicate rock layer." },
            { ar: "اللب الحديدي", en: "Iron core", r: 0.83, color: "#d9b26f", descAr: "لب ضخم بيشغل حوالي 85% من نصف قطر الكوكب.", descEn: "A huge core, about 85% of the planet's radius." },
        ],
    },
    {
        id: "venus", ar: "الزهرة", en: "Venus", tex: "/textures/planets/venus.jpg", color: "#e8c27a",
        radius: 0.95, dist: 14, au: 0.723, periodDays: 224.7, l0: 181.98, rotHours: -5832.5, tiltDeg: 177.4,
        atmo: { color: "#ffd99a", strength: 1.1 },
        facts: { diameterKm: 12104, massEarth: 0.815, gravity: 8.87, tempC: "462", moons: 0 },
        blurbAr: "أسخن كوكب بسبب غلاف جوي تقيل من ثاني أكسيد الكربون (احتباس حراري). بيلف عكس اتجاه باقي الكواكب.",
        blurbEn: "The hottest planet, thanks to a thick CO₂ atmosphere (greenhouse effect). It spins backwards compared to most planets.",
        layers: [
            crust("#a8743f"),
            { ar: "الوشاح", en: "Mantle", r: 0.98, color: "#d9733b", descAr: "صخور سخنة وشبه منصهرة.", descEn: "Hot, partly molten rock." },
            { ar: "اللب", en: "Core", r: 0.5, color: "#f2c14e", descAr: "حديد ونيكل.", descEn: "Iron and nickel." },
        ],
    },
    {
        id: "earth", ar: "الأرض", en: "Earth", tex: "/textures/planets/2k_earth.jpg", color: "#3d8bff",
        radius: 1, dist: 19, au: 1, periodDays: 365.256, l0: 100.46, rotHours: 23.934, tiltDeg: 23.44,
        atmo: { color: "#5aa9ff", strength: 1.35 },
        facts: { diameterKm: 12742, massEarth: 1, gravity: 9.81, tempC: "15", moons: 1 },
        blurbAr: "كوكبنا، والكوكب الوحيد المعروف إن فيه حياة. 71% من سطحه مية.",
        blurbEn: "Our home and the only known planet with life. 71% of its surface is water.",
        layers: [
            crust("#7a5a3a"),
            { ar: "الوشاح", en: "Mantle", r: 0.99, color: "#e8873a", descAr: "صخور سخنة بتتحرك ببطء وبتحرك القشرة (الصفائح التكتونية).", descEn: "Hot rock that flows slowly and moves the tectonic plates." },
            { ar: "اللب الخارجي", en: "Outer core", r: 0.55, color: "#f6c445", descAr: "حديد ونيكل سائل، وحركته بتعمل المجال المغناطيسي.", descEn: "Liquid iron-nickel whose motion creates Earth's magnetic field." },
            { ar: "اللب الداخلي", en: "Inner core", r: 0.19, color: "#fff3b0", descAr: "حديد صلب حرارته قريبة من سطح الشمس (5,400 درجة).", descEn: "Solid iron, about as hot as the Sun's surface (5,400 °C)." },
        ],
    },
    {
        id: "moon", ar: "القمر", en: "Moon", tex: "/textures/planets/moon.jpg", color: "#d6d6d6",
        radius: 0.27, dist: 0, au: 0, periodDays: 27.32, l0: 218.32, rotHours: 655.7, tiltDeg: 6.7,
        facts: { diameterKm: 3474, massEarth: 0.0123, gravity: 1.62, tempC: "-173 → 127", moons: 0 },
        blurbAr: "تابع الأرض الوحيد. بيلف حوالين نفسه في نفس مدة دورانه حوالين الأرض، علشان كده بنشوف دايماً نفس الوش.",
        blurbEn: "Earth's only natural satellite. It spins once per orbit, so we always see the same side.",
        layers: [
            crust("#9a9a9a"),
            { ar: "الوشاح", en: "Mantle", r: 0.97, color: "#b5835a", descAr: "صخور صلبة.", descEn: "Solid rock." },
            { ar: "اللب", en: "Core", r: 0.2, color: "#e8b04b", descAr: "لب حديدي صغير.", descEn: "A small iron core." },
        ],
    },
    {
        id: "mars", ar: "المريخ", en: "Mars", tex: "/textures/planets/mars.jpg", color: "#e2643d",
        radius: 0.6, dist: 25, au: 1.524, periodDays: 686.98, l0: 355.45, rotHours: 24.62, tiltDeg: 25.19,
        atmo: { color: "#ff9a6b", strength: 0.6 },
        facts: { diameterKm: 6779, massEarth: 0.107, gravity: 3.71, tempC: "-63", moons: 2 },
        blurbAr: "الكوكب الأحمر، ولونه من صدأ الحديد في تربته. فيه أعلى جبل في المجموعة الشمسية (أوليمبوس مونز).",
        blurbEn: "The Red Planet, coloured by rusty iron in its soil. Home to the tallest volcano in the solar system (Olympus Mons).",
        layers: [
            crust("#8a4a30"),
            { ar: "الوشاح", en: "Mantle", r: 0.97, color: "#c1502e", descAr: "صخور سيليكاتية.", descEn: "Silicate rock." },
            { ar: "اللب", en: "Core", r: 0.5, color: "#e8a54b", descAr: "حديد وكبريت.", descEn: "Iron and sulfur." },
        ],
    },
    {
        id: "jupiter", ar: "المشتري", en: "Jupiter", tex: "/textures/planets/jupiter.jpg", color: "#d8a46c",
        radius: 3, dist: 36, au: 5.203, periodDays: 4332.6, l0: 34.4, rotHours: 9.93, tiltDeg: 3.13,
        atmo: { color: "#ffd2a1", strength: 0.55 },
        facts: { diameterKm: 139820, massEarth: 317.8, gravity: 24.79, tempC: "-108", moons: 95 },
        blurbAr: "أكبر كوكب. عملاق غازي فيه البقعة الحمرا العظيمة: عاصفة أكبر من الأرض شغالة من مئات السنين.",
        blurbEn: "The largest planet: a gas giant with the Great Red Spot, a storm bigger than Earth raging for centuries.",
        layers: [
            { ar: "الغلاف الجوي", en: "Atmosphere", r: 1, color: "#c9a27a", descAr: "سحب أمونيا وهيدروجين وهيليوم.", descEn: "Clouds of ammonia over hydrogen and helium." },
            { ar: "هيدروجين جزيئي", en: "Molecular hydrogen", r: 0.97, color: "#e2cfae", descAr: "هيدروجين سائل تحت ضغط عالي.", descEn: "Liquid hydrogen under high pressure." },
            { ar: "هيدروجين فلزي", en: "Metallic hydrogen", r: 0.8, color: "#8aa9c9", descAr: "ضغط رهيب بيخلي الهيدروجين يوصّل الكهربا زي المعادن.", descEn: "Extreme pressure makes hydrogen conduct electricity like a metal." },
            { ar: "اللب", en: "Core", r: 0.15, color: "#f0c05a", descAr: "صخور وجليد.", descEn: "Rock and ice." },
        ],
    },
    {
        id: "saturn", ar: "زحل", en: "Saturn", tex: "/textures/planets/saturn.jpg", color: "#e9cf8f",
        radius: 2.6, dist: 50, au: 9.537, periodDays: 10759, l0: 49.94, rotHours: 10.7, tiltDeg: 26.73,
        atmo: { color: "#ffe7b0", strength: 0.5 },
        facts: { diameterKm: 116460, massEarth: 95.2, gravity: 10.44, tempC: "-139", moons: 146 },
        blurbAr: "مشهور بحلقاته المصنوعة من تلج وصخور. كثافته أقل من المية، يعني لو فيه حوض كفاية كان هيطفو!",
        blurbEn: "Famous for its rings of ice and rock. It is less dense than water — it would float in a big enough bathtub!",
        layers: [
            { ar: "الغلاف الجوي", en: "Atmosphere", r: 1, color: "#d9c08a", descAr: "هيدروجين وهيليوم.", descEn: "Hydrogen and helium." },
            { ar: "هيدروجين جزيئي", en: "Molecular hydrogen", r: 0.97, color: "#efe2b8", descAr: "هيدروجين سائل.", descEn: "Liquid hydrogen." },
            { ar: "هيدروجين فلزي", en: "Metallic hydrogen", r: 0.55, color: "#a3b8d4", descAr: "هيدروجين بيوصّل الكهربا.", descEn: "Electrically conducting hydrogen." },
            { ar: "اللب", en: "Core", r: 0.2, color: "#f0c05a", descAr: "صخور وجليد.", descEn: "Rock and ice." },
        ],
    },
    {
        id: "uranus", ar: "أورانوس", en: "Uranus", tex: "/textures/planets/uranus.jpg", color: "#8fe3ec",
        radius: 1.7, dist: 63, au: 19.19, periodDays: 30687, l0: 313.23, rotHours: -17.24, tiltDeg: 97.77,
        atmo: { color: "#9ff1ff", strength: 0.85 },
        facts: { diameterKm: 50724, massEarth: 14.5, gravity: 8.87, tempC: "-197", moons: 28 },
        blurbAr: "عملاق جليدي مايل على جنبه تقريباً (98 درجة)، فبيلف حوالين الشمس كأنه بيتدحرج.",
        blurbEn: "An ice giant tipped on its side (98°), so it rolls around the Sun.",
        layers: [
            { ar: "الغلاف الجوي", en: "Atmosphere", r: 1, color: "#9ee3ea", descAr: "هيدروجين وهيليوم وميثان (الميثان هو اللي بيديله اللون الأزرق).", descEn: "Hydrogen, helium and methane (methane gives the blue colour)." },
            { ar: "وشاح جليدي", en: "Icy mantle", r: 0.8, color: "#5fb8c9", descAr: "مية وأمونيا وميثان في حالة سائلة سخنة.", descEn: "Hot fluid water, ammonia and methane." },
            { ar: "اللب الصخري", en: "Rocky core", r: 0.25, color: "#c9a36b", descAr: "صخور وحديد.", descEn: "Rock and iron." },
        ],
    },
    {
        id: "neptune", ar: "نبتون", en: "Neptune", tex: "/textures/planets/neptune.jpg", color: "#4f7dff",
        radius: 1.65, dist: 75, au: 30.07, periodDays: 60190, l0: 304.88, rotHours: 16.11, tiltDeg: 28.32,
        atmo: { color: "#6fa8ff", strength: 0.9 },
        facts: { diameterKm: 49244, massEarth: 17.1, gravity: 11.15, tempC: "-201", moons: 16 },
        blurbAr: "أبعد كوكب عن الشمس، وفيه أسرع رياح في المجموعة الشمسية (أكتر من 2,000 كم/ساعة).",
        blurbEn: "The farthest planet, with the fastest winds in the solar system (over 2,000 km/h).",
        layers: [
            { ar: "الغلاف الجوي", en: "Atmosphere", r: 1, color: "#5b84d9", descAr: "هيدروجين وهيليوم وميثان.", descEn: "Hydrogen, helium and methane." },
            { ar: "وشاح جليدي", en: "Icy mantle", r: 0.8, color: "#3f7fd1", descAr: "مية وأمونيا وميثان.", descEn: "Water, ammonia and methane." },
            { ar: "اللب الصخري", en: "Rocky core", r: 0.25, color: "#c9a36b", descAr: "صخور وحديد.", descEn: "Rock and iron." },
        ],
    },
]

export const BODY: Record<BodyId, Body> = Object.fromEntries(BODIES.map((b) => [b.id, b])) as Record<BodyId, Body>
export const PLANETS = BODIES.filter((b) => b.id !== "sun" && b.id !== "moon")

/* ---------------- time ---------------- */

export const J2000_MS = Date.UTC(2000, 0, 1, 12)
export const daysNow = () => (Date.now() - J2000_MS) / 86400000
export const dateFromDays = (d: number) => new Date(J2000_MS + d * 86400000)

const RAD = Math.PI / 180

/** Heliocentric ecliptic longitude (radians) of a planet, d = days since J2000. */
export function helioLongitude(b: Body, d: number): number {
    return (b.l0 + (360 * d) / b.periodDays) * RAD
}

/** Moon's geocentric ecliptic longitude (radians, mean). */
export function moonLongitude(d: number): number {
    return (218.316 + 13.176396 * d) * RAD
}

/* ---------------- sky from Earth ---------------- */

/** Observer: Cairo */
export const OBSERVER = { latDeg: 30.04, lonDeg: 31.24, nameAr: "القاهرة", nameEn: "Cairo" }
const OBLIQUITY = 23.4393 * RAD

/** Geocentric ecliptic longitude (radians) of any body. */
export function geoLongitude(id: BodyId, d: number): number {
    const earth = BODY.earth
    const eL = helioLongitude(earth, d)
    if (id === "sun") return eL + Math.PI
    if (id === "moon") return moonLongitude(d)
    if (id === "earth") return 0
    const b = BODY[id]
    const pL = helioLongitude(b, d)
    const x = b.au * Math.cos(pL) - Math.cos(eL)
    const y = b.au * Math.sin(pL) - Math.sin(eL)
    return Math.atan2(y, x)
}

/**
 * Direction of a body in the observer's sky, as a unit vector in three.js world axes:
 * x = East, y = Up, -z = North. Ecliptic latitude is ignored (bodies sit on the ecliptic).
 */
export function skyDirection(id: BodyId, d: number): [number, number, number] {
    const lam = geoLongitude(id, d)
    const ra = Math.atan2(Math.sin(lam) * Math.cos(OBLIQUITY), Math.cos(lam))
    const dec = Math.asin(Math.sin(OBLIQUITY) * Math.sin(lam))
    const lst = (280.46061837 + 360.98564736629 * d + OBSERVER.lonDeg) * RAD
    const H = lst - ra
    const phi = OBSERVER.latDeg * RAD
    const east = -Math.cos(dec) * Math.sin(H)
    const north = Math.cos(phi) * Math.sin(dec) - Math.sin(phi) * Math.cos(dec) * Math.cos(H)
    const up = Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H)
    return [east, up, -north]
}

/** Local sidereal angle (radians) — used to turn the star field. */
export function siderealAngle(d: number): number {
    return (280.46061837 + 360.98564736629 * d + OBSERVER.lonDeg) * RAD
}

/* ---------------- search ---------------- */

const normalizeAr = (s: string) =>
    s.toLowerCase().trim()
        .replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/[ً-ْ]/g, "")

export function searchBodies(q: string): Body[] {
    const n = normalizeAr(q)
    if (!n) return []
    return BODIES.filter((b) => normalizeAr(b.ar).includes(n) || b.en.toLowerCase().includes(n))
}

/* ---------------- formatting ---------------- */

export function formatDay(hours: number, isAr: boolean): string {
    const h = Math.abs(hours)
    if (h < 48) return isAr ? `${h.toFixed(1)} ساعة` : `${h.toFixed(1)} h`
    return isAr ? `${(h / 24).toFixed(1)} يوم أرضي` : `${(h / 24).toFixed(1)} Earth days`
}

export function formatYear(days: number, isAr: boolean): string {
    if (days < 1000) return isAr ? `${days.toFixed(0)} يوم` : `${days.toFixed(0)} days`
    return isAr ? `${(days / 365.25).toFixed(1)} سنة` : `${(days / 365.25).toFixed(1)} years`
}
