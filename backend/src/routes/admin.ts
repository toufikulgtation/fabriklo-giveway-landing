import { Router, Response } from "express";
import { z } from "zod";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { prisma } from "../lib/prisma";
import { env } from "../lib/env";
import { AdminRequest, requireAdmin } from "../middleware/adminAuth";
import { adminLoginLimiter } from "../middleware/rateLimit";
import crypto from "crypto";
import { normalizeBdPhone } from "../lib/phone";
import { audit } from "../lib/audit";

export const adminRouter = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

/* POST /api/admin/login */
adminRouter.post("/login", adminLoginLimiter, async (req, res: Response) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Email and password are required." });
  if (!env.jwtSecret) return res.status(500).json({ error: "Server is not configured (JWT_SECRET)." });

  const admin = await prisma.adminUser.findUnique({ where: { email: parsed.data.email.toLowerCase() } });
  if (!admin || !(await bcrypt.compare(parsed.data.password, admin.passwordHash))) {
    await audit(req, "login_failed", `Failed sign-in attempt for ${parsed.data.email.toLowerCase()}`, {
      id: admin?.id ?? null,
      email: parsed.data.email.toLowerCase(),
    });
    return res.status(401).json({ error: "Invalid email or password." });
  }

  const token = jwt.sign({ id: admin.id, email: admin.email }, env.jwtSecret, { expiresIn: "12h" });
  res.cookie("admin_token", token, {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: env.isProduction ? "none" : "lax",
    maxAge: 12 * 60 * 60 * 1000,
  });
  await audit(req, "login", "Admin signed in", { id: admin.id, email: admin.email });
  res.json({ message: "Logged in", email: admin.email });
});

/* POST /api/admin/logout */
adminRouter.post("/logout", requireAdmin, async (req: AdminRequest, res: Response) => {
  await audit(req, "logout", "Admin signed out");
  res.clearCookie("admin_token", {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: env.isProduction ? "none" : "lax",
  });
  res.json({ message: "Logged out" });
});

/* GET /api/admin/me — who is signed in (session check for the panel) */
adminRouter.get("/me", requireAdmin, (req: AdminRequest, res: Response) => {
  res.json({ email: req.admin?.email ?? null });
});

/* GET /api/admin/stats */
adminRouter.get("/stats", requireAdmin, async (_req: AdminRequest, res: Response) => {
  const campaign = await prisma.campaign.findFirst({ where: { isActive: true }, orderBy: { id: "asc" } });
  const where = campaign ? { campaignId: campaign.id } : undefined;
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const [grouped, winners, redeemed, bySize, eligible, todayRegistrations, lastWinner, batchRows] = await Promise.all([
    prisma.registration.groupBy({ by: ["status"], where, _count: { _all: true } }),
    (prisma.registration as any).count({ where: { ...where, isWinner: true, status: { not: "cancelled" } } }),
    prisma.registration.count({ where: { ...where, status: "redeemed" } }),
    (prisma.registration as any).groupBy({
      by: ["size"],
      where: { ...where, status: { in: ["confirmed", "redeemed"] } },
      _count: { _all: true },
    }),
    (prisma.registration as any).count({ where: { ...where, status: "confirmed", isWinner: false } }),
    prisma.registration.count({ where: { ...where, status: { in: ["confirmed", "redeemed"] }, verifiedAt: { gte: startOfToday } } }),
    (prisma.registration as any).findFirst({
      where: { ...where, isWinner: true },
      orderBy: { winnerAt: "desc" },
      select: { winnerAt: true, drawBatch: true },
    }),
    (prisma.registration as any).groupBy({
      by: ["drawBatch"],
      where: { ...where, isWinner: true, drawBatch: { not: null } },
      _count: { _all: true },
      _max: { winnerAt: true },
    }),
  ]);
  const byStatus: Record<string, number> = {};
  for (const g of grouped) byStatus[g.status] = g._count._all;
  const sizeCounts: Record<string, number> = {};
  for (const g of bySize) if (g.size) sizeCounts[g.size] = g._count._all;
  res.json({
    campaign: campaign ? { title: campaign.title } : null,
    totalRegistrations: (byStatus.confirmed ?? 0) + (byStatus.redeemed ?? 0),
    winners,
    redeemed,
    byStatus,
    bySize: sizeCounts,
    eligible,
    todayRegistrations,
    drawBatches: batchRows.length,
    lastDraw: lastWinner
      ? {
          at: lastWinner.winnerAt,
          batch: lastWinner.drawBatch,
          winners: batchRows.find((b: any) => b.drawBatch === lastWinner.drawBatch)?._count?._all ?? null,
        }
      : null,
    recentBatches: batchRows
      .map((b: any) => ({ batch: b.drawBatch, winners: b._count._all, at: b._max?.winnerAt ?? null }))
      .sort((a: any, b: any) => String(b.at).localeCompare(String(a.at)))
      .slice(0, 5),
  });
});

/* GET /api/admin/registrations?search=&status=&page=&limit= */
adminRouter.get("/registrations", requireAdmin, async (req: AdminRequest, res: Response) => {
  const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
  const status = typeof req.query.status === "string" ? req.query.status : "";
  const page = Math.max(1, Number(req.query.page ?? 1) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 20) || 20));

  const where: Record<string, unknown> = {};
  if (status) where.status = status;
  const size = typeof req.query.size === "string" ? req.query.size : "";
  if (["M", "L", "XL", "XXL"].includes(size)) where.size = size;
  if (req.query.winner === "true") where.isWinner = true;
  if (search) {
    where.OR = [
      { phone: { contains: search } },
      { code: { contains: search, mode: "insensitive" } },
      { name: { contains: search, mode: "insensitive" } },
    ];
  }

  const [total, items] = await Promise.all([
    prisma.registration.count({ where: where as never }),
    (prisma.registration as any).findMany({
      where: where as never,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true, name: true, phone: true, address: true, size: true, code: true, status: true,
        ipAddress: true, riskFlags: true, createdAt: true, verifiedAt: true,
        isWinner: true, winnerAt: true, drawBatch: true, redeemedAt: true,
      },
    }),
  ]);
  res.json({ total, page, limit, items });
});

const patchSchema = z.object({
  action: z.enum(["cancel", "redeem", "unblock"]),
});

/* PATCH /api/admin/registrations/:id  { action: cancel | redeem | unblock } */
adminRouter.patch("/registrations/:id", requireAdmin, async (req: AdminRequest, res: Response) => {
  const id = Number(req.params.id);
  const parsed = patchSchema.safeParse(req.body);
  if (!id || !parsed.success) return res.status(400).json({ error: "Invalid request." });

  const registration = await prisma.registration.findUnique({ where: { id } });
  if (!registration) return res.status(404).json({ error: "Registration not found." });

  if (parsed.data.action === "redeem") {
    if (registration.status !== "confirmed" || !(registration as any).isWinner) {
      return res.status(400).json({ error: "Only a draw winner can be redeemed." });
    }
    const updated = await prisma.registration.update({
      where: { id },
      data: { status: "redeemed", redeemedAt: new Date() },
    });
    await audit(req, "redeem", `Redeemed ${registration.code ?? id} (${registration.name}) from registrations list`);
    return res.json({ id: updated.id, status: updated.status });
  }

  if (parsed.data.action === "cancel") {
    if (registration.status === "cancelled") return res.json({ id, status: "cancelled" });
    // Cancelling frees nothing (registration is unlimited); the entry is
    // excluded from future draws and can no longer be redeemed.
    const updated = await prisma.registration.update({
      where: { id },
      data: { status: "cancelled" },
    });
    await audit(req, "cancel", `Cancelled registration ${registration.code ?? id} (${registration.name})`);
    return res.json({ id: updated.id, status: updated.status });
  }

  // unblock: a cancelled registration goes back to pending_otp so the
  // participant can register again with the same phone/device.
  if (registration.status !== "cancelled") {
    return res.status(400).json({ error: "Only a cancelled registration can be unblocked." });
  }
  const updated = await prisma.registration.update({
    where: { id },
    data: { status: "pending_otp", code: null, verifiedAt: null, isWinner: false, winnerAt: null, drawBatch: null } as any,
  });
  await audit(req, "restore", `Restored/unblocked registration #${id} (${registration.name})`);
  res.json({ id: updated.id, status: updated.status });
});

/* GET /api/admin/export.csv */
adminRouter.get("/export.csv", requireAdmin, async (req: AdminRequest, res: Response) => {
  const items = await (prisma.registration as any).findMany({
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, phone: true, address: true, size: true, code: true, status: true, isWinner: true, winnerAt: true, drawBatch: true, createdAt: true, verifiedAt: true, redeemedAt: true },
  });
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const header = "id,name,phone,address,size,code,status,is_winner,winner_at,draw_batch,created_at,verified_at,redeemed_at";
  const lines = items.map((r: any) =>
    [r.id, r.name, r.phone, r.address, r.size ?? "", r.code ?? "", r.status, r.isWinner ? "yes" : "no", r.winnerAt?.toISOString() ?? "", r.drawBatch ?? "", r.createdAt.toISOString(), r.verifiedAt?.toISOString() ?? "", r.redeemedAt?.toISOString() ?? ""]
      .map(esc)
      .join(",")
  );
  await audit(req, "export_csv", `Exported ${items.length} registrations to CSV`);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", "attachment; filename=registrations.csv");
  res.send([header, ...lines].join("\n"));
});

const drawSchema = z.object({ count: z.number().int().min(1).max(10000) });

/* POST /api/admin/draw { count } — randomly select N winners by draw.
   Eligible: verified (confirmed), not cancelled, not already a winner.
   Uses crypto.randomInt Fisher-Yates shuffle for a fair draw. */
adminRouter.post("/draw", requireAdmin, async (req: AdminRequest, res: Response) => {
  const parsed = drawSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Provide count: how many winners to draw." });

  const campaign = await prisma.campaign.findFirst({ where: { isActive: true }, orderBy: { id: "asc" } });
  if (!campaign) return res.status(400).json({ error: "No active campaign." });

  const eligible = await (prisma.registration as any).findMany({
    where: { campaignId: campaign.id, status: "confirmed", isWinner: false },
    select: { id: true },
  });
  if (eligible.length === 0) {
    return res.status(400).json({ error: "No eligible registrations left for the draw." });
  }
  const count = Math.min(parsed.data.count, eligible.length);

  const ids = eligible.map((r: any) => r.id as number);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  const winnerIds = ids.slice(0, count);
  const drawBatch = `draw-${new Date().toISOString()}`;
  const winnerAt = new Date();

  await (prisma.registration as any).updateMany({
    where: { id: { in: winnerIds } },
    data: { isWinner: true, winnerAt, drawBatch },
  });

  const winners = await (prisma.registration as any).findMany({
    where: { id: { in: winnerIds } },
    orderBy: { winnerAt: "desc" },
    select: { id: true, name: true, phone: true, address: true, size: true, code: true, status: true, winnerAt: true, drawBatch: true },
  });
  await audit(
    req,
    "draw",
    `Drew ${winners.length} winners from ${eligible.length} eligible registrations (batch ${drawBatch})`
  );
  res.json({ drawBatch, requested: parsed.data.count, drawn: winners.length, eligibleBeforeDraw: eligible.length, winners });
});

/* GET /api/admin/winners?search=&status=waiting|redeemed&page=&limit= */
adminRouter.get("/winners", requireAdmin, async (req: AdminRequest, res: Response) => {
  const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
  const status = typeof req.query.status === "string" ? req.query.status : "";
  const page = Math.max(1, Number(req.query.page ?? 1) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 20) || 20));
  const where: Record<string, unknown> = { isWinner: true, status: { not: "cancelled" } };
  if (status === "redeemed") where.status = "redeemed";
  if (status === "waiting") where.status = "confirmed";
  if (search) {
    where.OR = [
      { phone: { contains: search } },
      { code: { contains: search, mode: "insensitive" } },
      { name: { contains: search, mode: "insensitive" } },
    ];
  }
  const [total, winners] = await Promise.all([
    (prisma.registration as any).count({ where }),
    (prisma.registration as any).findMany({
      where,
      orderBy: { winnerAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
      select: { id: true, name: true, phone: true, address: true, size: true, code: true, status: true, winnerAt: true, drawBatch: true, redeemedAt: true },
    }),
  ]);
  res.json({ total, page, limit, winners });
});

const redeemSchema = z.object({ code: z.string().trim().min(3), phone: z.string().trim().min(6).max(20) });

/* POST /api/admin/redeem { code, phone } — single-use collection check:
   code must belong to a winner and match the registered mobile number. */
adminRouter.post("/redeem", requireAdmin, async (req: AdminRequest, res: Response) => {
  const parsed = redeemSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Provide the registration code and mobile number." });
  const phone = normalizeBdPhone(parsed.data.phone);
  if (!phone) return res.status(400).json({ error: "Please enter a valid Bangladeshi mobile number." });

  const registration = await (prisma.registration as any).findUnique({
    where: { code: parsed.data.code.toUpperCase() },
  });
  if (!registration) return res.status(404).json({ error: "Registration code not found." });
  if (registration.phone !== phone) {
    return res.status(400).json({ error: "This code does not match the registered mobile number." });
  }
  if (!registration.isWinner || registration.status === "cancelled") {
    return res.status(400).json({ error: "This registration is not a draw winner." });
  }
  if (registration.status === "redeemed") {
    return res.status(409).json({ error: "This code has already been redeemed." });
  }
  const updated = await prisma.registration.update({
    where: { id: registration.id },
    data: { status: "redeemed", redeemedAt: new Date() },
  });
  await audit(req, "redeem", `Redeemed ${registration.code} (${registration.name}, size ${registration.size ?? "-"}) at collection`);
  res.json({ id: updated.id, status: updated.status, name: registration.name, size: registration.size });
});

/* GET /api/admin/audit?search=&action=&page=&limit= — append-only admin log */
adminRouter.get("/audit", requireAdmin, async (req: AdminRequest, res: Response) => {
  const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
  const action = typeof req.query.action === "string" ? req.query.action : "";
  const page = Math.max(1, Number(req.query.page ?? 1) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 20) || 20));
  const where: Record<string, unknown> = {};
  if (action) where.action = action;
  if (search) {
    where.OR = [
      { details: { contains: search, mode: "insensitive" } },
      { adminEmail: { contains: search, mode: "insensitive" } },
      { action: { contains: search, mode: "insensitive" } },
    ];
  }
  try {
    const [total, items] = await Promise.all([
      (prisma as any).adminAuditLog.count({ where }),
      (prisma as any).adminAuditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        select: { id: true, adminEmail: true, action: true, details: true, ipAddress: true, createdAt: true },
      }),
    ]);
    res.json({ total, page, limit, items });
  } catch {
    // Audit table not migrated yet: panel shows an empty log instead of erroring.
    res.json({ total: 0, page, limit, items: [], unavailable: true });
  }
});
