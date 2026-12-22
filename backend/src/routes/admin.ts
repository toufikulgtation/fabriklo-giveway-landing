import { Router, Response } from "express";
import { z } from "zod";
import * as bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { prisma } from "../lib/prisma";
import { env } from "../lib/env";
import { AdminRequest, requireAdmin } from "../middleware/adminAuth";
import { adminLoginLimiter } from "../middleware/rateLimit";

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
    return res.status(401).json({ error: "Invalid email or password." });
  }

  const token = jwt.sign({ id: admin.id, email: admin.email }, env.jwtSecret, { expiresIn: "12h" });
  res.cookie("admin_token", token, {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: env.isProduction ? "none" : "lax",
    maxAge: 12 * 60 * 60 * 1000,
  });
  res.json({ message: "Logged in", email: admin.email });
});

/* POST /api/admin/logout */
adminRouter.post("/logout", (_req, res: Response) => {
  res.clearCookie("admin_token");
  res.json({ message: "Logged out" });
});

/* GET /api/admin/stats */
adminRouter.get("/stats", requireAdmin, async (_req: AdminRequest, res: Response) => {
  const campaign = await prisma.campaign.findFirst({ where: { isActive: true }, orderBy: { id: "asc" } });
  const grouped = await prisma.registration.groupBy({
    by: ["status"],
    where: campaign ? { campaignId: campaign.id } : undefined,
    _count: { _all: true },
  });
  const byStatus: Record<string, number> = {};
  for (const g of grouped) byStatus[g.status] = g._count._all;
  res.json({
    campaign: campaign
      ? { title: campaign.title, totalSlots: campaign.totalSlots, confirmedCount: campaign.confirmedCount }
      : null,
    byStatus,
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
  if (search) {
    where.OR = [
      { phone: { contains: search } },
      { code: { contains: search, mode: "insensitive" } },
      { name: { contains: search, mode: "insensitive" } },
    ];
  }

  const [total, items] = await Promise.all([
    prisma.registration.count({ where: where as never }),
    prisma.registration.findMany({
      where: where as never,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true, name: true, phone: true, address: true, code: true, status: true,
        ipAddress: true, riskFlags: true, createdAt: true, verifiedAt: true, redeemedAt: true,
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
    if (registration.status !== "confirmed") {
      return res.status(400).json({ error: "Only a confirmed registration can be redeemed." });
    }
    const updated = await prisma.registration.update({
      where: { id },
      data: { status: "redeemed", redeemedAt: new Date() },
    });
    return res.json({ id: updated.id, status: updated.status });
  }

  if (parsed.data.action === "cancel") {
    if (registration.status === "cancelled") return res.json({ id, status: "cancelled" });
    const updated = await prisma.$transaction(async (tx: any) => {
      const reg = await tx.registration.update({ where: { id }, data: { status: "cancelled" } });
      // Free the slot and promote the oldest waitlisted registration.
      if (registration.status === "confirmed") {
        const next = await tx.registration.findFirst({
          where: { campaignId: registration.campaignId, status: "waitlisted" },
          orderBy: { verifiedAt: "asc" },
        });
        if (next) {
          await tx.registration.update({ where: { id: next.id }, data: { status: "confirmed" } });
        } else {
          await tx.campaign.update({
            where: { id: registration.campaignId },
            data: { confirmedCount: { decrement: 1 } },
          });
        }
      }
      return reg;
    });
    return res.json({ id: updated.id, status: updated.status });
  }

  // unblock: a cancelled registration goes back to pending_otp so the
  // participant can register again with the same phone/device.
  if (registration.status !== "cancelled") {
    return res.status(400).json({ error: "Only a cancelled registration can be unblocked." });
  }
  const updated = await prisma.registration.update({
    where: { id },
    data: { status: "pending_otp", code: null, verifiedAt: null },
  });
  res.json({ id: updated.id, status: updated.status });
});

/* GET /api/admin/export.csv */
adminRouter.get("/export.csv", requireAdmin, async (_req: AdminRequest, res: Response) => {
  const items = await prisma.registration.findMany({
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, phone: true, address: true, code: true, status: true, createdAt: true, verifiedAt: true, redeemedAt: true },
  });
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const header = "id,name,phone,address,code,status,created_at,verified_at,redeemed_at";
  const lines = items.map((r: any) =>
    [r.id, r.name, r.phone, r.address, r.code ?? "", r.status, r.createdAt.toISOString(), r.verifiedAt?.toISOString() ?? "", r.redeemedAt?.toISOString() ?? ""]
      .map(esc)
      .join(",")
  );
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", "attachment; filename=registrations.csv");
  res.send([header, ...lines].join("\n"));
});
