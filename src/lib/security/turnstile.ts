// Cloudflare Turnstile server-side verification (DECISIONS #51). Turnstile is the optional
// invisible bot gate on the public contact form; the widget produces a token, and this confirms
// it server-side before we spend any DB work.

const SITEVERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/**
 * Verify a Turnstile token. Turnstile is an OPTIONAL extra layer: when no secret is configured the
 * gate is off and we allow the submission (the form is still protected by the honeypot and the
 * Upstash per-IP rate limit). Set TURNSTILE_SECRET_KEY (+ NEXT_PUBLIC_TURNSTILE_SITE_KEY) to turn
 * the challenge back on. With a secret configured, a missing or invalid token always fails.
 */
export async function verifyTurnstile(
  token: string | null,
  remoteIp?: string,
): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) {
    console.warn(
      "[turnstile] TURNSTILE_SECRET_KEY not set — skipping bot verification.",
    );
    return true;
  }
  if (!token) return false;

  try {
    const form = new URLSearchParams();
    form.set("secret", secret);
    form.set("response", token);
    if (remoteIp) form.set("remoteip", remoteIp);

    const response = await fetch(SITEVERIFY_URL, {
      method: "POST",
      body: form,
    });
    if (!response.ok) return false;

    const data = (await response.json()) as { success?: boolean };
    return data.success === true;
  } catch (error) {
    console.error("[turnstile] verification error:", error);
    return false;
  }
}
