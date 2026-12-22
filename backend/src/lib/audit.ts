import { Request } from "express";
import { prisma } from "./prisma";

/**
 * Record an admin action in the audit log. Fire-and-forget with errors
 * swallowed (logged to console) so auditing can never break the action
 * itself — e.g. before the audit migration has been applied.
 */
export async function audit(
  req: Request & { admin?: { id: number; email: string } },
  action: string,
  details?: string,
  adminOverride?: { id?: number | null; email?: string | null }
): Promise<void> {
  try {
    await (prisma as any).adminAuditLog.create({
      data: {
        adminId: adminOverride?.id ?? req.admin?.id ?? null,
        adminEmail: adminOverride?.email ?? req.admin?.email ?? null,
        action,
        details: details ?? null,
        ipAddress: req.ip ?? null,
      },
    });
  } catch (err) {
    console.error("Audit log write failed:", err instanceof Error ? err.message : err);
  }
}
