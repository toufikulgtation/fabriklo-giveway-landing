import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../lib/env";

export interface AdminRequest extends Request {
  admin?: { id: number; email: string };
}

export function requireAdmin(req: AdminRequest, res: Response, next: NextFunction) {
  const token = req.cookies?.admin_token as string | undefined;
  if (!token) return res.status(401).json({ error: "Not logged in" });
  try {
    const payload = jwt.verify(token, env.jwtSecret) as { id: number; email: string };
    req.admin = { id: payload.id, email: payload.email };
    next();
  } catch {
    return res.status(401).json({ error: "Session expired. Please log in again." });
  }
}
