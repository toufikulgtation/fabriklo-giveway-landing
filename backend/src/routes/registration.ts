import { Router, Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { normalizeBdPhone } from "../lib/phone";
import { generateOtp, generateRegistrationCode, hashFingerprint, hashOtp, timingSafeEqual } from "../lib/crypto";
import { sendSms } from "../services/sms";
import { verifyTurnstile } from "../services/turnstile";
import { otpSendLimiter, otpVerifyLimiter } from "../middleware/rateLimit";
import {
  bestDeviceMatchScore,
  DEVICE_MATCH_BLOCK_SCORE,
  DEVICE_MATCH_FLAG_SCORE,
  DeviceSignals,
} from "../lib/deviceMatch";

export const registrationRouter = Router();

const OTP_EXPIRY_MINUTES = 5;
const OTP_MAX_ATTEMPTS = 5;
const RESEND_COOLDOWN_SECONDS = 60;
const OTP_MAX_PER_HOUR = 5;

async function getActiveCampaign() {
  return prisma.campaign.findFirst({ where: { isActive: true }, orderBy: { id: "asc" } });
}

async function logAttempt(phone: string | null, fpHash: string | null, ip: string | undefined, result: string, reason?: string) {
  try {
    await prisma.registrationAttempt.create({
      data: { phone, deviceFingerprintHash: fpHash, ipAddress: ip ?? null, result, reason: reason ?? null },
    });
  } catch {
    // Audit logging must never break the main flow.
  }
}

async function issueOtp(phone: string) {
  const otp = generateOtp();
  // Invalidate any previous unconsumed OTPs for this phone.
  await prisma.otpCode.updateMany({
    where: { phone, consumedAt: null },
    data: { consumedAt: new Date() },
  });
  await prisma.otpCode.create({
    data: {
      phone,
      codeHash: hashOtp(phone, otp),
      expiresAt: new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000),
    },
  });
  await sendSms(phone, `Your giveaway registration OTP is ${otp}. It expires in ${OTP_EXPIRY_MINUTES} minutes.`);
}

/* GET /api/campaign/status */
registrationRouter.get("/campaign/status", async (_req: Request, res: Response) => {
  const campaign = await getActiveCampaign();
  if (!campaign) return res.json({ active: false, totalRegistrations: 0 });
  const now = new Date();
  const inWindow =
    (!campaign.startsAt || campaign.startsAt <= now) && (!campaign.endsAt || campaign.endsAt >= now);
  // Registration is unlimited; winners are selected by draw.
  const totalRegistrations = await prisma.registration.count({
    where: { campaignId: campaign.id, status: { in: ["confirmed", "redeemed"] } },
  });
  res.json({
    active: inWindow,
    title: campaign.title,
    totalRegistrations,
  });
});

// Hardware-bound device signals (see lib/deviceMatch.ts). Optional so an
// older cached frontend without signals can still register; bounded so the
// payload cannot be abused as free-form storage.
const deviceSignalsSchema = z
  .object({
    webglVendor: z.string().max(200).nullable().optional(),
    webglRenderer: z.string().max(300).nullable().optional(),
    webglMaxTextureSize: z.number().int().min(0).max(1_000_000).nullable().optional(),
    canvasHash: z.string().max(64).nullable().optional(),
    audioHash: z.string().max(64).nullable().optional(),
    fontsHash: z.string().max(64).nullable().optional(),
    screenWidth: z.number().int().min(0).max(100_000).nullable().optional(),
    screenHeight: z.number().int().min(0).max(100_000).nullable().optional(),
    colorDepth: z.number().int().min(0).max(128).nullable().optional(),
    pixelRatio: z.number().min(0).max(20).nullable().optional(),
    hardwareConcurrency: z.number().int().min(0).max(1024).nullable().optional(),
    deviceMemory: z.number().min(0).max(4096).nullable().optional(),
    timezone: z.string().max(100).nullable().optional(),
    timezoneOffset: z.number().int().min(-2000).max(2000).nullable().optional(),
    languages: z.array(z.string().max(35)).max(5).optional(),
    platform: z.string().max(100).nullable().optional(),
    maxTouchPoints: z.number().int().min(0).max(100).nullable().optional(),
  })
  .optional();

const startSchema = z.object({
  name: z.string().trim().min(2).max(100),
  phone: z.string().trim().min(6).max(20),
  address: z.string().trim().min(5).max(300),
  size: z.enum(["M", "L", "XL", "XXL"]),
  fingerprint: z.string().trim().min(8).max(200),
  deviceSignals: deviceSignalsSchema,
  turnstileToken: z.string().optional(),
});

/**
 * Highest hardware-signal match score against existing registrations.
 * Candidates are capped at the most recent 5,000 non-cancelled rows with
 * signals — plenty for this campaign and keeps the check O(n) with a small
 * constant. Beyond that scale, prefilter by timezone/screen in SQL first.
 */
const DEVICE_MATCH_CANDIDATE_LIMIT = 5000;

async function deviceMatchScore(
  campaignId: number,
  signals: DeviceSignals | undefined,
  excludeRegistrationId?: number
): Promise<number> {
  if (!signals) return 0;
  const candidates = await (prisma.registration as any).findMany({
    where: {
      campaignId,
      status: { not: "cancelled" },
      deviceSignals: { not: null },
      ...(excludeRegistrationId ? { id: { not: excludeRegistrationId } } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: DEVICE_MATCH_CANDIDATE_LIMIT,
    select: { id: true, deviceSignals: true },
  });
  return bestDeviceMatchScore(signals, candidates);
}

/* POST /api/registrations/start */
registrationRouter.post("/registrations/start", otpSendLimiter, async (req: Request, res: Response) => {
  const parsed = startSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Please fill in all fields correctly." });
  const { name, address, size, fingerprint, deviceSignals, turnstileToken } = parsed.data;

  const phone = normalizeBdPhone(parsed.data.phone);
  if (!phone) return res.status(400).json({ error: "Please enter a valid Bangladeshi mobile number." });

  const fpHash = hashFingerprint(fingerprint);
  const ip = req.ip;

  const campaign = await getActiveCampaign();
  if (!campaign) return res.status(400).json({ error: "Registration is not open right now." });

  // 1) Duplicate check BEFORE captcha/OTP, so no SMS is wasted on duplicates.
  const existing = await prisma.registration.findFirst({
    where: {
      campaignId: campaign.id,
      status: { not: "cancelled" },
      OR: [{ phone }, { deviceFingerprintHash: fpHash }],
    },
  });

  const isSamePending =
    existing && existing.status === "pending_otp" && existing.phone === phone && existing.deviceFingerprintHash === fpHash;

  if (existing && !isSamePending) {
    await logAttempt(phone, fpHash, ip, "rejected", "duplicate_phone_or_device");
    return res.status(409).json({
      error: "This mobile number or device has already been registered.",
      code: "already_registered",
    });
  }

  // 1b) Same-device check via hardware signals. The browser fingerprint
  // changes across browsers (Chrome -> Edge) and the phone can be swapped,
  // but GPU/screen/fonts/canvas traits stay the same on one machine.
  // A near-certain match is blocked here, before captcha/OTP; a mid-range
  // match is allowed and flagged for admin review (see risk flags below).
  const matchScore = await deviceMatchScore(
    campaign.id,
    deviceSignals as DeviceSignals | undefined,
    isSamePending && existing ? existing.id : undefined
  );
  if (matchScore >= DEVICE_MATCH_BLOCK_SCORE) {
    await logAttempt(phone, fpHash, ip, "rejected", `duplicate_device_signals_${matchScore}`);
    return res.status(409).json({
      error: "This mobile number or device has already been registered.",
      code: "already_registered",
    });
  }

  // 2) Captcha (skipped in dev when not configured).
  const captchaOk = await verifyTurnstile(turnstileToken, ip);
  if (!captchaOk) {
    await logAttempt(phone, fpHash, ip, "rejected", "captcha_failed");
    return res.status(400).json({ error: "Captcha verification failed. Please try again." });
  }

  // 3) OTP rate limit per phone (in addition to per-IP limiter).
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
  const recentOtps = await prisma.otpCode.count({ where: { phone, createdAt: { gte: oneHourAgo } } });
  if (recentOtps >= OTP_MAX_PER_HOUR) {
    return res.status(429).json({ error: "Too many OTP requests for this number. Please try again later." });
  }

  // 4) Risk flags (for admin review, not auto-reject).
  const [sameIpCount, sameAddressCount] = await Promise.all([
    ip ? prisma.registration.count({ where: { campaignId: campaign.id, ipAddress: ip, status: { not: "cancelled" } } }) : 0,
    prisma.registration.count({ where: { campaignId: campaign.id, address, status: { not: "cancelled" } } }),
  ]);
  const riskFlags: Record<string, boolean | number> = {};
  if (sameIpCount >= 3) riskFlags.same_ip_many = true;
  if (sameAddressCount >= 3) riskFlags.same_address_many = true;
  if (matchScore >= DEVICE_MATCH_FLAG_SCORE) {
    riskFlags.possible_same_device = true;
    riskFlags.device_match_score = matchScore;
  }

  // 5) Create or refresh the pending registration.
  if (isSamePending && existing) {
    await prisma.registration.update({
      where: { id: existing.id },
      data: {
        name,
        address,
        size,
        ipAddress: ip ?? null,
        userAgent: req.get("user-agent") ?? null,
        deviceSignals: deviceSignals ?? undefined,
        riskFlags,
      } as any,
    });
  } else {
    await prisma.registration.create({
      data: {
        campaignId: campaign.id,
        name,
        phone,
        address,
        size,
        deviceFingerprintHash: fpHash,
        deviceSignals: deviceSignals ?? null,
        ipAddress: ip ?? null,
        userAgent: req.get("user-agent") ?? null,
        status: "pending_otp",
        riskFlags,
      } as any,
    });
  }

  await issueOtp(phone);
  await logAttempt(phone, fpHash, ip, "otp_sent");
  res.json({ message: "OTP sent to your mobile number.", phone });
});

const verifySchema = z.object({
  phone: z.string().trim().min(6).max(20),
  otp: z.string().trim().regex(/^\d{6}$/),
});

/* POST /api/registrations/verify */
registrationRouter.post("/registrations/verify", otpVerifyLimiter, async (req: Request, res: Response) => {
  const parsed = verifySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Please enter the 6-digit OTP." });
  const phone = normalizeBdPhone(parsed.data.phone);
  if (!phone) return res.status(400).json({ error: "Please enter a valid Bangladeshi mobile number." });

  const campaign = await getActiveCampaign();
  if (!campaign) return res.status(400).json({ error: "Registration is not open right now." });

  const registration = await prisma.registration.findFirst({
    where: { campaignId: campaign.id, phone, status: { not: "cancelled" } },
  });
  if (!registration) return res.status(404).json({ error: "No registration found for this number. Please register first." });
  if (registration.status !== "pending_otp") {
    return res.status(409).json({ error: "This mobile number has already been registered.", code: "already_registered" });
  }

  const otpRecord = await prisma.otpCode.findFirst({
    where: { phone, consumedAt: null },
    orderBy: { createdAt: "desc" },
  });
  if (!otpRecord || otpRecord.expiresAt < new Date()) {
    return res.status(400).json({ error: "OTP expired. Please request a new one." });
  }
  if (otpRecord.attempts >= OTP_MAX_ATTEMPTS) {
    return res.status(429).json({ error: "Too many wrong attempts. Please request a new OTP." });
  }

  const isCorrect = timingSafeEqual(otpRecord.codeHash, hashOtp(phone, parsed.data.otp));
  if (!isCorrect) {
    await prisma.otpCode.update({ where: { id: otpRecord.id }, data: { attempts: { increment: 1 } } });
    await logAttempt(phone, registration.deviceFingerprintHash, req.ip, "rejected", "wrong_otp");
    const left = OTP_MAX_ATTEMPTS - (otpRecord.attempts + 1);
    return res.status(400).json({ error: left > 0 ? `Wrong OTP. ${left} attempt(s) left.` : "Wrong OTP. Please request a new one." });
  }

  // Registration is unlimited: every verified registration is confirmed
  // with a unique code and entered into the winner draw.
  const result = await prisma.$transaction(async (tx: any) => {
    const fresh = await tx.registration.findUnique({ where: { id: registration.id } });
    if (!fresh || fresh.status !== "pending_otp") {
      return { alreadyDone: true as const, status: fresh?.status, code: fresh?.code ?? null };
    }
    let code = generateRegistrationCode();
    for (let i = 0; i < 5; i++) {
      const clash = await tx.registration.findUnique({ where: { code } });
      if (!clash) break;
      code = generateRegistrationCode();
    }
    const updated = await tx.registration.update({
      where: { id: registration.id },
      data: { status: "confirmed", code, verifiedAt: new Date() },
    });
    await tx.otpCode.update({ where: { id: otpRecord.id }, data: { consumedAt: new Date() } });
    return { alreadyDone: false as const, status: updated.status, code: updated.code };
  });

  if (result.alreadyDone) {
    return res.status(409).json({ error: "This mobile number has already been registered.", code: "already_registered" });
  }

  await logAttempt(phone, registration.deviceFingerprintHash, req.ip, "verified", result.status);
  // Confirmation SMS (best effort; registration is already saved).
  try {
    await sendSms(
      phone,
      `Registration confirmed. Your code is ${result.code}. Winners are selected by draw and notified by SMS. Please keep your code safe.`
    );
  } catch (err) {
    console.error("Confirmation SMS failed:", err);
  }

  res.json({ status: result.status, code: result.code });
});

const resendSchema = z.object({ phone: z.string().trim().min(6).max(20) });

/* POST /api/registrations/resend-otp */
registrationRouter.post("/registrations/resend-otp", otpSendLimiter, async (req: Request, res: Response) => {
  const parsed = resendSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Please enter a valid mobile number." });
  const phone = normalizeBdPhone(parsed.data.phone);
  if (!phone) return res.status(400).json({ error: "Please enter a valid Bangladeshi mobile number." });

  const campaign = await getActiveCampaign();
  if (!campaign) return res.status(400).json({ error: "Registration is not open right now." });

  const registration = await prisma.registration.findFirst({
    where: { campaignId: campaign.id, phone, status: "pending_otp" },
  });
  if (!registration) return res.status(404).json({ error: "No pending registration for this number." });

  const lastOtp = await prisma.otpCode.findFirst({ where: { phone }, orderBy: { createdAt: "desc" } });
  if (lastOtp) {
    const elapsed = (Date.now() - lastOtp.createdAt.getTime()) / 1000;
    if (elapsed < RESEND_COOLDOWN_SECONDS) {
      return res.status(429).json({
        error: `Please wait ${Math.ceil(RESEND_COOLDOWN_SECONDS - elapsed)} seconds before requesting a new OTP.`,
      });
    }
  }
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
  const recentOtps = await prisma.otpCode.count({ where: { phone, createdAt: { gte: oneHourAgo } } });
  if (recentOtps >= OTP_MAX_PER_HOUR) {
    return res.status(429).json({ error: "Too many OTP requests for this number. Please try again later." });
  }

  await issueOtp(phone);
  res.json({ message: "A new OTP has been sent." });
});
