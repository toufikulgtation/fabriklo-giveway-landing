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
