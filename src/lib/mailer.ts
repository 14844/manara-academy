import nodemailer from "nodemailer";

/**
 * Server-only. Sends the platform's own emails over SMTP (Gmail by default).
 * Settings live in Vercel: SMTP_USER + SMTP_PASS (a Gmail "app password").
 * Moving to a custom domain later is only settings: SMTP_HOST, SMTP_PORT and MAIL_FROM.
 */
const SENDER_NAME = "أكاديمية المنارة";

export function mailerReady(): boolean {
    return !!process.env.SMTP_USER?.trim() && !!process.env.SMTP_PASS?.trim();
}

export async function sendMail(mail: { to: string; subject: string; html: string; text: string }): Promise<void> {
    const user = process.env.SMTP_USER!.trim();
    const port = Number(process.env.SMTP_PORT) || 465;
    const transport = nodemailer.createTransport({
        host: process.env.SMTP_HOST?.trim() || "smtp.gmail.com",
        port,
        secure: port === 465,
        requireTLS: port !== 465,
        // Google shows the app password in groups of four; the spaces are not part of it
        auth: { user, pass: process.env.SMTP_PASS!.replace(/\s+/g, "") },
        connectionTimeout: 8000,
        greetingTimeout: 8000,
        socketTimeout: 12000,
    });
    await transport.sendMail({ from: { name: SENDER_NAME, address: process.env.MAIL_FROM?.trim() || user }, ...mail });
}
