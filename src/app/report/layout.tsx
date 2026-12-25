import type { Metadata } from "next"

// The link itself is the key: keep it out of search engines and out of the Referer header.
export const metadata: Metadata = {
    title: "متابعة الطالب",
    description: "صفحة متابعة ولي الأمر على أكاديمية المنارة",
    robots: { index: false, follow: false },
    referrer: "no-referrer",
}

export default function ReportLayout({ children }: { children: React.ReactNode }) {
    return children
}
