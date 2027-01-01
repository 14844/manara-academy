import path from "path"
import { Document, Font, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer"
import { PLATFORM, acceptedAtText, proofFacts, signerFacts, type AgreementRecord } from "@/lib/teacher-agreement"

/** The contract as a real PDF (selectable text), built on the server from the stored record. Server only. */

const fonts = path.join(process.cwd(), "src/assets/fonts")
Font.register({
    family: "Plex",
    fonts: [
        { src: path.join(fonts, "IBMPlexSansArabic-Regular.woff"), fontWeight: 400 },
        { src: path.join(fonts, "IBMPlexSansArabic-Bold.woff"), fontWeight: 700 },
    ],
})
// never cut a word at the end of a line
Font.registerHyphenationCallback((word) => [word])

const INK = "#16202e"
const SOFT = "#5b6675"
const LINE = "#d5dae1"
const s = StyleSheet.create({
    page: { fontFamily: "Plex", fontSize: 10, color: INK, paddingTop: 74, paddingBottom: 62, paddingHorizontal: 48, lineHeight: 1.7 },
    header: { position: "absolute", top: 26, left: 48, right: 48, flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center", borderBottomWidth: 1, borderBottomColor: LINE, paddingBottom: 7 },
    // placed from the top of the A4 page (842pt): "bottom" puts it in the wrong place
    footer: { position: "absolute", top: 797, left: 48, right: 48, flexDirection: "row-reverse", justifyContent: "space-between", borderTopWidth: 1, borderTopColor: LINE, paddingTop: 6, fontSize: 8, color: SOFT },
    brand: { fontSize: 12, fontWeight: 700 },
    small: { fontSize: 8.5, color: SOFT },
    title: { fontSize: 21, fontWeight: 700, textAlign: "center", lineHeight: 1.5 },
    intro: { textAlign: "center", color: SOFT, marginBottom: 14 },
    party: { borderWidth: 1, borderColor: LINE, borderRadius: 5, marginBottom: 10 },
    partyTitle: { backgroundColor: "#eef1f5", paddingHorizontal: 12, paddingVertical: 4, fontWeight: 700, fontSize: 10.5, textAlign: "right" },
    partyBody: { paddingHorizontal: 12, paddingVertical: 6 },
    row: { flexDirection: "row-reverse", marginVertical: 1.2 },
    label: { width: 104, color: SOFT, textAlign: "right" },
    value: { flex: 1, textAlign: "right" },
    h: { fontSize: 11.5, fontWeight: 700, textAlign: "right", marginTop: 11, marginBottom: 2 },
    num: { width: 30, color: SOFT, textAlign: "right", fontSize: 9, paddingTop: 0.8 },
    sign: { width: "47%", borderWidth: 1, borderColor: LINE, borderRadius: 5, padding: 12, minHeight: 128 },
})

const LRM = "\u200e"
const isArabic = (t: string) => /[\u0600-\u06FF]/.test(t)
const BLANK = "........................................"

/** Arabic runs right to left; emails, numbers and hashes stay left to right but sit on the right side. */
function T({ children, style }: { children: string; style?: any }) {
    // names and addresses may be typed with tashkeel, which the PDF engine puts in the wrong place
    return <Text style={[{ direction: isArabic(children) ? "rtl" : "ltr" }, style]}>{children.replace(/[\u064B-\u0652]/g, "")}</Text>
}
function Row({ label, value }: { label: string; value: string }) {
    // long unbroken values (the hash) need places where the line may end
    const v = /^[a-f0-9]{64}$/.test(value) ? value.replace(/(.{32})(?=.)/g, "$1 ") : value
    return (
        <View style={s.row} wrap={false}>
            <T style={s.label}>{label}</T>
            <T style={s.value}>{v}</T>
        </View>
    )
}

function Contract({ r }: { r: AgreementRecord }) {
    const p = r.platform || PLATFORM
    return (
        <Document title={`اتفاقية مدرس - ${r.signed_name}`} author="أكاديمية المنارة" language="ar">
            <Page size="A4" style={s.page}>
                <View style={s.header} fixed>
                    {/* Arabic text needs a fixed width here, otherwise it is not drawn */}
                    <T style={[s.brand, { width: 200, textAlign: "right" }]}>أكاديمية المنارة</T>
                    <T style={[s.small, { width: 220, textAlign: "left" }]}>{`رقم العقد: ${LRM}${r.contract_no || r.version}${LRM}`}</T>
                </View>

                <T style={s.title}>اتفاقية تقديم محتوى تعليمي</T>
                <T style={s.intro}>{`أبرمت إلكترونيا في ${acceptedAtText(r.accepted_at)}، بين كل من:`}</T>

                <View style={s.party} wrap={false}>
                    <T style={s.partyTitle}>{'الطرف الأول: "المنصة"'}</T>
                    <View style={s.partyBody}>
                        <Row label="الاسم" value={p.name} />
                        <Row label="الموقع الإلكتروني" value={p.website} />
                        <Row label="يمثلها" value={p.representative || BLANK} />
                        <Row label="بصفته" value={p.capacity || BLANK} />
                    </View>
                </View>
                <View style={s.party} wrap={false}>
                    <T style={s.partyTitle}>{'الطرف الثاني: "المدرس"'}</T>
                    <View style={s.partyBody}>
                        {signerFacts(r).map(([k, v]) => (
                            <Row key={k} label={k} value={v} />
                        ))}
                    </View>
                </View>

                {r.text.map((sec, i) => (
                    <View key={sec.title}>
                        {sec.items.map((t, j) => (
                            <View key={j} wrap={false}>
                                {/* the title travels with its first item, so it is never left alone at the end of a page */}
                                {j === 0 && <T style={s.h}>{`البند ${i + 1}: ${sec.title}`}</T>}
                                <View style={s.row}>
                                    <Text style={s.num}>{`${i + 1}.${j + 1}`}</Text>
                                    <T style={s.value}>{t}</T>
                                </View>
                            </View>
                        ))}
                    </View>
                ))}

                <View wrap={false} style={{ marginTop: 20 }}>
                    <T style={s.h}>التوقيعات</T>
                    <View style={{ flexDirection: "row-reverse", justifyContent: "space-between", marginTop: 4 }}>
                        <View style={s.sign}>
                            <T style={{ fontWeight: 700, textAlign: "right" }}>الطرف الأول (المنصة)</T>
                            <T style={{ textAlign: "right" }}>{p.representative || `الاسم: ${BLANK.slice(0, 30)}`}</T>
                            <T style={{ textAlign: "right", marginTop: 34, color: SOFT }}>{`التوقيع: ${BLANK.slice(0, 28)}`}</T>
                        </View>
                        <View style={s.sign}>
                            <T style={{ fontWeight: 700, textAlign: "right" }}>الطرف الثاني (المدرس)</T>
                            <T style={{ textAlign: "right" }}>{r.signed_name}</T>
                            <T style={[s.small, { textAlign: "right" }]}>{`وافق إلكترونيا في ${acceptedAtText(r.accepted_at)}`}</T>
                            <T style={{ textAlign: "right", marginTop: 16, color: SOFT }}>{`التوقيع: ${BLANK.slice(0, 28)}`}</T>
                        </View>
                    </View>
                </View>

                <View style={[s.party, { marginTop: 16 }]} wrap={false}>
                    <T style={s.partyTitle}>سجل الموافقة الإلكترونية</T>
                    <View style={[s.partyBody, { fontSize: 8.5 }]}>
                        {proofFacts(r).map(([k, v]) => (
                            <Row key={k} label={k} value={v} />
                        ))}
                    </View>
                </View>

                <View style={s.footer} fixed>
                    <Text style={{ direction: "rtl", width: 200, textAlign: "right" }} render={({ pageNumber, totalPages }) => `صفحة ${pageNumber} من ${totalPages}`} />
                    <T>{p.website}</T>
                </View>
            </Page>
        </Document>
    )
}

export const agreementPdf = (r: AgreementRecord) => renderToBuffer(<Contract r={r} />)
