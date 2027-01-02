"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import * as z from "zod"
import { auth, db } from "@/lib/firebase/config"
import { signInWithCustomToken } from "firebase/auth"
import { doc, getDoc } from "firebase/firestore"
import { Button } from "@/components/ui/button"
import {
    Form,
    FormControl,
    FormField,
    FormItem,
    FormLabel,
    FormMessage,
} from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import { toast } from "sonner"
import { logActivity } from "@/lib/activity-logger"
import { Loader2, Eye, EyeOff } from "lucide-react"
import { getHomeRouteForRole, getRoleLabel } from "@/lib/permissions"

const loginSchema = z.object({
    email: z.string().email({ message: "البريد الإلكتروني غير صحيح" }),
    password: z.string().min(6, { message: "كلمة المرور يجب أن تكون ٦ أحرف على الأقل" }),
})

import { useSearchParams } from "next/navigation"
import { useEffect } from "react"
import { getLabsNext } from "@/components/auth/status-guard"

/** onSuccess: when given (e.g. the lab guest gate), stay on the current page instead of navigating. */
export function LoginForm({ onSuccess }: { onSuccess?: () => void } = {}) {
    const router = useRouter()
    const searchParams = useSearchParams()
    const [isLoading, setIsLoading] = useState(false)
    const [showPassword, setShowPassword] = useState(false)
    // admin only, from a new browser: the code sent to his inbox
    const [needCode, setNeedCode] = useState(false)
    const [code, setCode] = useState("")

    useEffect(() => {
        const error = searchParams.get('error')
        if (error === 'session_conflict') {
            toast.error("تنبيه: تم تسجيل الدخول من جهاز آخر. تم تسجيل خروجك من الجلسة السابقة لضمان أمان حسابك.")
        }
        if (error === 'admin_step') toast.info("زوّدنا حماية حساب الأدمن. سجّل دخول مرة واحدة من جديد.")
        if (getLabsNext()) {
            toast.info("المعامل للأعضاء بس — سجّل دخول أو اعمل حساب مجاني علشان تدخل")
        }
    }, [searchParams])

    const form = useForm<z.infer<typeof loginSchema>>({
        resolver: zodResolver(loginSchema),
        defaultValues: {
            email: "",
            password: "",
        },
    })

    async function onSubmit(values: z.infer<typeof loginSchema>) {
        setIsLoading(true)
        const email = values.email.trim().toLowerCase()
        try {
            // Password is verified on our server (escalating lockout), which returns a one-time sign-in token
            const loginRes = await fetch('/api/auth/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email, password: values.password, ...(needCode ? { code } : {}) }),
            })
            const loginData = await loginRes.json().catch(() => ({}))
            if (loginRes.ok && loginData.needCode) {
                setNeedCode(true)
                setCode("")
                toast.success("بعتنا كود على إيميلك")
                return
            }
            if (!loginRes.ok || !loginData.token) {
                const e: any = new Error(loginData.error || "البريد الإلكتروني أو كلمة المرور غير صحيحة")
                e.code = 'manara/login'
                throw e
            }
            const userCredential = await signInWithCustomToken(auth, loginData.token)

            console.log("LoginForm: Login successful for:", userCredential.user.uid)

            // 1. Get or Generate Device ID and Session ID
            let deviceId = localStorage.getItem('manara_device_id')
            if (!deviceId) {
                deviceId = crypto.randomUUID()
                localStorage.setItem('manara_device_id', deviceId)
            }
            // 2. Set server session and register device/session (server generates the sessionId).
            // Flag the login as in-progress so StatusGuard doesn't treat the new server session as a conflict.
            try { sessionStorage.setItem('manara_login_pending', '1') } catch {}
            const idToken = await userCredential.user.getIdToken()
            const sessionResponse = await fetch('/api/auth/session', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ idToken, deviceId })
            })

            if (!sessionResponse.ok) {
                try { sessionStorage.removeItem('manara_login_pending') } catch {}
                localStorage.removeItem('manara_active_session_id')
                const errData = await sessionResponse.json().catch(() => ({}))
                await auth.signOut()
                throw new Error(errData.error || "فشل إنشاء جلسة الدخول")
            }

            const sessionData = await sessionResponse.json().catch(() => ({}))
            if (sessionData?.sessionId) {
                localStorage.setItem('manara_active_session_id', sessionData.sessionId)
            }
            try { sessionStorage.removeItem('manara_login_pending') } catch {}

            if (sessionData?.stopped) {
                router.push("/restricted-access?reason=account")
                return
            }

            // a student on a VPN: the gate comes up now, over whatever page opens next
            if (sessionData?.vpn) window.dispatchEvent(new Event("manara:vpn"))

            // 3. Fetch user profile to determine role
            const profileRef = doc(db, "profiles", userCredential.user.uid)
            console.log("LoginForm: Fetching profile from Firestore...")
            const profileSnap = await getDoc(profileRef)

            if (!profileSnap.exists()) {
                console.warn("LoginForm: PROFILE MISSING in Firestore for UID:", userCredential.user.uid)
                toast.error("حدث خطأ: ملف المستخدم غير موجود في قاعدة البيانات")
                setIsLoading(false)
                return
            }

            const profile = profileSnap.data()
            console.log("LoginForm: Profile retrieved, role:", profile?.role)

            toast.success("تم تسجيل الدخول بنجاح")

            // Log activity
            logActivity({
                action: "user_login",
                category: "auth",
                title: "تسجيل دخول مستخدم",
                description: `قام المستخدم "${profile?.full_name || userCredential.user.email}" بتسجيل الدخول إلى حسابه بنجاح كـ (${getRoleLabel(profile?.role)})`,
                status: "success",
                user_id: userCredential.user.uid,
                user_name: profile?.full_name || userCredential.user.displayName || "مستخدم",
                user_email: userCredential.user.email || email,
                user_role: profile?.role || "student",
                metadata: {
                    role: profile?.role,
                    email: email,
                }
            }).catch(() => {})

            if (onSuccess) {
                setIsLoading(false)
                onSuccess()
                return
            }
            const homeRoute = getLabsNext() || getHomeRouteForRole(profile?.role)
            try {
                console.log("LoginForm: Navigating to", homeRoute)
                await router.push(homeRoute)
            } catch (navError) {
                console.error("LoginForm: Navigation failed, forcing reload:", navError)
                window.location.href = homeRoute
            }
        } catch (error: any) {
            console.error("LoginForm: Root Error:", error)
            let message = "حدث خطأ أثناء تسجيل الدخول، يرجى المحاولة مرة أخرى."
            if (error.code === 'manara/login') {
                // already logged server-side
                toast.error(error.message)
                return
            }
            if (error?.message && !error.code) {
                message = error.message
            } else if (error.code === 'auth/user-not-found' || error.code === 'auth/wrong-password' || error.code === 'auth/invalid-credential') {
                message = "البريد الإلكتروني أو كلمة المرور غير صحيحة"
            } else if (error.code === 'auth/network-request-failed') {
                message = "لا يوجد اتصال بالإنترنت، يرجى التحقق من الشبكة."
            } else if (error.code === 'auth/too-many-requests') {
                message = "محاولات كثيرة خاطئة، يرجى الانتظار قليلاً ثم المحاولة."
            }

            // Log login failure
            logActivity({
                action: "user_login_failed",
                category: "auth",
                title: "فشل تسجيل دخول",
                description: `محاولة تسجيل دخول فاشلة بالحساب (${email}): ${message}`,
                status: "failed",
                user_email: email,
                error_message: error.message || message,
                metadata: {
                    attempted_email: email,
                    error_code: error.code,
                }
            }).catch(() => {})

            toast.error(message)
        } finally {
            try { sessionStorage.removeItem('manara_login_pending') } catch {}
            setIsLoading(false)
        }
    }

    return (
        <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                {needCode && (
                    <div className="space-y-2">
                        <label htmlFor="admin-code" className="text-sm font-medium">الكود اللي وصلك على الإيميل</label>
                        <Input id="admin-code" autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} dir="ltr" placeholder="000000" className="h-14 text-center text-2xl font-bold tracking-[0.4em]" />
                        <p className="text-sm text-muted-foreground">بنطلبه مرة واحدة لكل متصفح جديد. لو مالقيتوش بص على الرسايل المزعجة (Spam).</p>
                        <button type="button" onClick={() => { setNeedCode(false); setCode("") }} className="min-h-11 text-sm font-bold underline-offset-4 hover:underline">ارجع أو اطلب كود جديد</button>
                    </div>
                )}
                <div className={needCode ? "hidden" : "space-y-4"}>
                <FormField
                    control={form.control}
                    name="email"
                    render={({ field }) => (
                        <FormItem>
                            <FormLabel>البريد الإلكتروني</FormLabel>
                            <FormControl>
                                <Input type="email" autoComplete="email" placeholder="example@mail.com" {...field} dir="ltr" className="h-12" />
                            </FormControl>
                            <FormMessage />
                        </FormItem>
                    )}
                />
                <FormField
                    control={form.control}
                    name="password"
                    render={({ field }) => (
                        <FormItem>
                            <div className="flex items-center justify-between gap-3">
                                <FormLabel>كلمة المرور</FormLabel>
                                <Link href="/forgot-password" className="inline-flex min-h-11 items-center text-sm font-bold underline-offset-4 hover:underline">نسيت كلمة المرور؟</Link>
                            </div>
                            <FormControl>
                                <div className="relative">
                                    <Input 
                                        type={showPassword ? "text" : "password"} 
                                        placeholder="••••••••" 
                                        {...field} 
                                        dir="ltr" 
                                        autoComplete="current-password"
                                        className="h-12 pr-12"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPassword(!showPassword)}
                                        aria-label={showPassword ? "اخفي كلمة المرور" : "اظهر كلمة المرور"}
                                        className="absolute right-0 top-0 flex h-12 w-12 items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
                                    >
                                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                    </button>
                                </div>
                            </FormControl>
                            <FormMessage />
                        </FormItem>
                    )}
                />
                </div>
                <Button type="submit" className="h-12 w-full text-base font-bold" disabled={isLoading || (needCode && code.length !== 6)}>
                    {isLoading && <Loader2 className="ml-2 h-4 w-4 animate-spin" />}
                    تسجيل الدخول
                </Button>
            </form>
        </Form>
    )
}
