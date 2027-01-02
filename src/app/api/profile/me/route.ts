import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase/admin";
import { getServerAuth, logActor, type ServerUser } from "@/lib/server-auth";
import { isOwnAvatarUrl } from "@/lib/media-security";
import { errorText, logServerActivity } from "@/lib/server-activity-logger";

/**
 * GET /api/profile/me
 * Returns the current user's full profile (public + private).
 * Only the authenticated user can access their own data.
 */
export async function GET(request: Request) {
    try {
        const user = await getServerAuth(request);
        if (!user) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const [publicSnap, privateSnap] = await Promise.all([
            adminDb.doc(`profiles/${user.uid}`).get(),
            adminDb.doc(`profiles_private/${user.uid}`).get(),
        ]);

        if (!publicSnap.exists) {
            return NextResponse.json({ error: "Profile not found" }, { status: 404 });
        }

        const publicData = publicSnap.data() || {};
        const privateData = privateSnap.exists ? privateSnap.data() || {} : {};

        return NextResponse.json({
            ...publicData,
            ...privateData,
        });
    } catch {
        return NextResponse.json({ error: "حدث خطأ داخلي" }, { status: 500 });
    }
}

/**
 * PUT /api/profile/me
 * Updates current user's profile.
 * Public fields -> profiles/{uid}
 * Private fields (phone) -> profiles_private/{uid}
 */
export async function PUT(request: Request) {
    let user: ServerUser | null = null;
    try {
        user = await getServerAuth(request);
        if (!user) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const body = await request.json();
        const { full_name, specialty, bio, phone, avatar_url } = body;

        // Disallow modifying personal data for non-admins (students and instructors can only change avatar)
        const isTryingToChangePersonalData = 
            full_name !== undefined ||
            specialty !== undefined ||
            bio !== undefined ||
            phone !== undefined;

        if (user.role !== "admin" && isTryingToChangePersonalData) {
            await logServerActivity({
                action: "profile_update_denied",
                category: "security",
                title: "محاولة تعديل بيانات شخصية مرفوضة",
                description: `حاول ${user.profile?.full_name || user.email} تعديل بياناته الشخصية الموثقة (غير مسموح إلا للإدارة)`,
                status: "failed",
                ...logActor(user),
                metadata: { fields: ["full_name", "specialty", "bio", "phone"].filter(k => (body as any)[k] !== undefined) },
            }, request);
            return NextResponse.json({
                error: "البيانات الشخصية للقراءة فقط وموثقة في المنصة. لتعديلها يرجى التواصل مع الإدارة. يُسمح فقط بتغيير الصورة الشخصية."
            }, { status: 403 });
        }

        const now = new Date().toISOString();
        const publicUpdate: Record<string, any> = { updated_at: now };

        // Validate full_name (admin only)
        if (full_name !== undefined) {
            if (typeof full_name !== "string" || full_name.trim().length < 2 || full_name.trim().length > 70) {
                return NextResponse.json({ error: "الاسم بالكامل يجب أن يكون بين حرفين و 70 حرفاً" }, { status: 400 });
            }
            publicUpdate.full_name = full_name.trim();
        }

        if (specialty !== undefined) {
            publicUpdate.specialty = typeof specialty === "string" ? specialty.slice(0, 100).trim() : "";
        }

        if (bio !== undefined) {
            publicUpdate.bio = typeof bio === "string" ? bio.slice(0, 500).trim() : "";
        }

        // Validate avatar_url: length limit and must belong strictly to platform storage
        if (avatar_url !== undefined && avatar_url !== "") {
            if (!isOwnAvatarUrl(avatar_url, user.uid)) {
                return NextResponse.json({ error: "ارفع الصورة من المنصة نفسها" }, { status: 400 });
            }
            publicUpdate.avatar_url = avatar_url;
        } else if (avatar_url === "") {
            publicUpdate.avatar_url = "";
        }

        const privateUpdate: Record<string, any> = { updated_at: now };
        if (phone !== undefined) {
            if (typeof phone === "string" && phone.trim().length > 30) {
                return NextResponse.json({ error: "رقم الهاتف غير صالح" }, { status: 400 });
            }
            privateUpdate.phone = phone ? phone.trim() : "";
        }

        await Promise.all([
            adminDb.doc(`profiles/${user.uid}`).set(publicUpdate, { merge: true }),
            adminDb.doc(`profiles_private/${user.uid}`).set(privateUpdate, { merge: true }),
        ]);

        const changed = [...Object.keys(publicUpdate), ...Object.keys(privateUpdate)].filter(k => k !== "updated_at");
        await logServerActivity({
            action: "profile_updated",
            category: "client",
            title: "تحديث الملف الشخصي",
            description: `قام ${user.profile?.full_name || user.email} بتحديث: ${changed.join("، ") || "لا شيء"}`,
            status: "success",
            ...logActor(user),
            metadata: { fields: changed },
        }, request);

        return NextResponse.json({ success: true });
    } catch (err: any) {
        console.error("Profile update error:", err);
        if (user) {
            await logServerActivity({
                action: "profile_update_failed",
                category: "client",
                title: "فشل تحديث الملف الشخصي",
                description: `فشل تحديث الملف الشخصي لـ ${user.profile?.full_name || user.email}`,
                status: "failed",
                ...logActor(user),
                error_message: errorText(err),
            }, request);
        }
        return NextResponse.json({ error: "حدث خطأ داخلي" }, { status: 500 });
    }
}
