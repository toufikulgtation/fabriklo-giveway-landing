import type { DeviceSignals } from "./deviceSignals";

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "http://localhost:4000";

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      headers: { "Content-Type": "application/json" },
      // Send/receive the httpOnly admin cookie (needed by /api/admin/*).
      credentials: "include",
      ...options,
    });
  } catch {
    throw new ApiError("Could not connect to the server. Please check your connection and try again.", 0);
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string; code?: string } & T;
  if (!res.ok) {
    throw new ApiError(data.error ?? "Something went wrong. Please try again.", res.status, data.code);
  }
  return data;
}

export interface CampaignStatus {
  active: boolean;
  title?: string;
  totalRegistrations: number;
}

export const api = {
  campaignStatus: () => request<CampaignStatus>("/api/campaign/status"),
  startRegistration: (body: {
    name: string;
    phone: string;
    address: string;
    /** T-shirt size chosen on the form; saved by the backend. */
    size: "M" | "L" | "XL" | "XXL";
    fingerprint: string;
    /** Hardware-bound signals for cross-browser same-device matching. */
    deviceSignals?: DeviceSignals;
    turnstileToken?: string;
  }) =>
    request<{ message: string; phone: string }>("/api/registrations/start", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  verifyOtp: (body: { phone: string; otp: string }) =>
    request<{ status: "confirmed"; code: string }>("/api/registrations/verify", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  resendOtp: (body: { phone: string }) =>
    request<{ message: string }>("/api/registrations/resend-otp", {
      method: "POST",
      body: JSON.stringify(body),
    }),
};

/* ------------------------------- admin API ------------------------------- */

export interface AdminStats {
  campaign: { title: string } | null;
  totalRegistrations: number;
  winners: number;
  redeemed: number;
  byStatus: Record<string, number>;
  bySize: Record<string, number>;
  eligible: number;
  todayRegistrations: number;
  drawBatches: number;
  lastDraw: { at: string | null; batch: string | null; winners: number | null } | null;
  recentBatches: { batch: string; winners: number; at: string | null }[];
}

export interface AdminAuditEntry {
  id: number;
  adminEmail: string | null;
  action: string;
  details: string | null;
  ipAddress: string | null;
  createdAt: string;
}

export interface AdminRegistration {
  id: number;
  name: string;
  phone: string;
  address: string;
  size: "M" | "L" | "XL" | "XXL" | null;
  code: string | null;
  status: string;
  ipAddress?: string | null;
  riskFlags?: Record<string, boolean | number> | null;
  createdAt: string;
  verifiedAt: string | null;
  isWinner: boolean;
  winnerAt: string | null;
  drawBatch: string | null;
  redeemedAt: string | null;
}

export interface AdminWinner {
  id: number;
  name: string;
  phone: string;
  address: string;
  size: "M" | "L" | "XL" | "XXL" | null;
  code: string | null;
  status: string;
  winnerAt: string | null;
  drawBatch: string | null;
  redeemedAt?: string | null;
}

export interface DrawResult {
  drawBatch: string;
  requested: number;
  drawn: number;
  eligibleBeforeDraw: number;
  winners: AdminWinner[];
}

export const adminApi = {
  login: (body: { email: string; password: string }) =>
    request<{ message: string; email: string }>("/api/admin/login", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  logout: () =>
    request<{ message: string }>("/api/admin/logout", { method: "POST" }),
  me: () => request<{ email: string | null }>("/api/admin/me"),
  stats: () => request<AdminStats>("/api/admin/stats"),
  registrations: (params: {
    search?: string;
    status?: string;
    size?: string;
    winner?: boolean;
    page?: number;
    limit?: number;
  }) => {
    const q = new URLSearchParams();
    if (params.search) q.set("search", params.search);
    if (params.status) q.set("status", params.status);
    if (params.size) q.set("size", params.size);
    if (params.winner) q.set("winner", "true");
    q.set("page", String(params.page ?? 1));
    q.set("limit", String(params.limit ?? 20));
    return request<{ total: number; page: number; limit: number; items: AdminRegistration[] }>(
      `/api/admin/registrations?${q.toString()}`,
    );
  },
  patchRegistration: (id: number, action: "cancel" | "redeem" | "unblock") =>
    request<{ id: number; status: string }>(`/api/admin/registrations/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ action }),
    }),
  draw: (count: number) =>
    request<DrawResult>("/api/admin/draw", {
      method: "POST",
      body: JSON.stringify({ count }),
    }),
  winners: (params?: { search?: string; status?: string; page?: number; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.search) q.set("search", params.search);
    if (params?.status) q.set("status", params.status);
    q.set("page", String(params?.page ?? 1));
    q.set("limit", String(params?.limit ?? 20));
    return request<{ total: number; page: number; limit: number; winners: AdminWinner[] }>(
      `/api/admin/winners?${q.toString()}`,
    );
  },
  audit: (params?: { search?: string; action?: string; page?: number; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.search) q.set("search", params.search);
    if (params?.action) q.set("action", params.action);
    q.set("page", String(params?.page ?? 1));
    q.set("limit", String(params?.limit ?? 20));
    return request<{ total: number; page: number; limit: number; items: AdminAuditEntry[]; unavailable?: boolean }>(
      `/api/admin/audit?${q.toString()}`,
    );
  },
  redeem: (body: { code: string; phone: string }) =>
    request<{ id: number; status: string; name: string; size: string | null }>("/api/admin/redeem", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  /** CSV is not JSON, so fetch it as a blob (with the admin cookie). */
  exportCsv: async (): Promise<Blob> => {
    let res: Response;
    try {
      res = await fetch(`${API_BASE}/api/admin/export.csv`, { credentials: "include" });
    } catch {
      throw new ApiError("Could not connect to the server. Please check your connection and try again.", 0);
    }
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      throw new ApiError(data.error ?? "CSV export failed. Please try again.", res.status);
    }
    return res.blob();
  },
};
