import FingerprintJS from "@fingerprintjs/fingerprintjs";

let cached: string | null = null;

/** Device fingerprint (visitorId). Stable across incognito/cookie clearing. */
export async function getDeviceFingerprint(): Promise<string> {
  if (cached) return cached;
  const agent = await FingerprintJS.load();
  const result = await agent.get();
  cached = result.visitorId;
  return cached;
}
