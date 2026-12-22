import { env } from "../lib/env";

/**
 * Verify a Cloudflare Turnstile token server-side.
 * When TURNSTILE_SECRET_KEY is not configured (local dev), verification is
 * skipped. In production the key must be set, otherwise this throws.
 */
export async function verifyTurnstile(token: string | undefined, ip?: string): Promise<boolean> {
  if (!env.turnstileSecretKey) {
    if (env.isProduction) {
      throw new Error("TURNSTILE_SECRET_KEY is not configured");
    }
    return true; // dev mode: captcha skipped
  }
  if (!token) return false;

  const body = new URLSearchParams({
    secret: env.turnstileSecretKey,
    response: token,
    ...(ip ? { remoteip: ip } : {}),
  });

  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const data = (await res.json().catch(() => ({}))) as { success?: boolean };
  return data.success === true;
}
