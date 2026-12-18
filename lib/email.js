export function emailConfigured(env = process.env) {
    return Boolean(env.RESEND_API_KEY?.trim() && env.RESEND_FROM_EMAIL?.trim()) && env.RESEND_SENDING_ENABLED !== "false";
}

export async function sendEmail({ to, subject, text, replyTo = process.env.RESEND_REPLY_TO }) {
    if (!emailConfigured()) throw new Error("Email is not configured: set RESEND_API_KEY and RESEND_FROM_EMAIL and enable sending.");
    const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        signal: AbortSignal.timeout(8000),
        headers: {
            Authorization: `Bearer ${process.env.RESEND_API_KEY.trim()}`,
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            from: process.env.RESEND_FROM_EMAIL.trim(),
            to: Array.isArray(to) ? to : [to],
            subject,
            text,
            ...(replyTo ? { reply_to: replyTo } : {})
        })
    });
    if (!response.ok) throw new Error(`Resend error ${response.status}: the email provider rejected the request. Check the verified sender, provider configuration, and email activity.`);
    const result = await response.json();
    if (typeof result.id !== "string" || !result.id) throw new Error("Resend returned no message ID. Acceptance is unconfirmed; check email activity before retrying.");
    return { id: result.id };
}
