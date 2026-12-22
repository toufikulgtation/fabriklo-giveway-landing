import crypto from "crypto";

/** SHA-256 hash with an app-level pepper from env (falls back to a dev value). */
export function sha256(value: string): string {
  const pepper = process.env.HASH_PEPPER ?? "dev-only-pepper-change-in-production";
  return crypto.createHash("sha256").update(`${pepper}:${value}`).digest("hex");
}

export function hashFingerprint(fingerprint: string): string {
  return sha256(`fingerprint:${fingerprint}`);
}

export function hashOtp(phone: string, otp: string): string {
  return sha256(`otp:${phone}:${otp}`);
}

export function generateOtp(): string {
  return String(crypto.randomInt(100000, 1000000));
}

/** Human-friendly unique registration code, e.g. GV-8K2QX4MP */
export function generateRegistrationCode(): string {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = crypto.randomBytes(8);
  let code = "";
  for (const b of bytes) code += alphabet[b % alphabet.length];
  return `GV-${code}`;
}

export function timingSafeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}
