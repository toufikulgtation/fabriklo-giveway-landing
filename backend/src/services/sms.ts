import { env } from "../lib/env";

/**
 * SMS provider abstraction.
 * - Development (no gateway configured): logs the message to the console.
 *   This is for local testing ONLY and is disabled in production.
 * - Production: POSTs JSON { to, message, senderId } to SMS_GATEWAY_URL with
 *   Bearer auth. Adapt the payload here to your provider's API format.
 */
export async function sendSms(to: string, message: string): Promise<void> {
  if (!env.smsGatewayUrl || !env.smsGatewayApiKey) {
    if (env.isProduction) {
      throw new Error("SMS gateway is not configured (SMS_GATEWAY_URL / SMS_GATEWAY_API_KEY)");
    }
    console.log(`[DEV SMS] to=${to} message="${message}"`);
    return;
  }

  const res = await fetch(env.smsGatewayUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${env.smsGatewayApiKey}`,
    },
    body: JSON.stringify({
      to,
      message,
      ...(env.smsSenderId ? { senderId: env.smsSenderId } : {}),
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`SMS gateway error ${res.status}: ${text.slice(0, 200)}`);
  }
}
