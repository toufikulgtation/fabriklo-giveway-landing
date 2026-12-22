import dotenv from "dotenv";

dotenv.config();

export const env = {
  nodeEnv: process.env.NODE_ENV ?? "development",
  isProduction: process.env.NODE_ENV === "production",
  port: Number(process.env.PORT ?? 4000),
  frontendOrigin: process.env.FRONTEND_ORIGIN ?? "http://localhost:5173",
  databaseUrl: process.env.DATABASE_URL ?? "",
  jwtSecret: process.env.JWT_SECRET ?? "",
  turnstileSecretKey: process.env.TURNSTILE_SECRET_KEY ?? "",
  smsGatewayUrl: process.env.SMS_GATEWAY_URL ?? "",
  smsGatewayApiKey: process.env.SMS_GATEWAY_API_KEY ?? "",
  smsSenderId: process.env.SMS_SENDER_ID ?? "",
};
