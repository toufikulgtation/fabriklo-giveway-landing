import rateLimit from "express-rate-limit";

const json = (message: string) => ({ error: message });

/** General API limit per IP. */
export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: json("Too many requests. Please try again later."),
});

/** Registration start / OTP sending: strict, prevents SMS bombing. */
export const otpSendLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: json("Too many OTP requests. Please try again later."),
});

/** OTP verification attempts per IP. */
export const otpVerifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: json("Too many attempts. Please try again later."),
});

/** Admin login attempts. */
export const adminLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: json("Too many login attempts. Please try again later."),
});
