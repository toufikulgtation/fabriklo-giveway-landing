import express, { NextFunction, Request, Response } from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { env } from "./lib/env";
import { prisma } from "./lib/prisma";
import { registrationRouter } from "./routes/registration";
import { adminRouter } from "./routes/admin";
import { apiLimiter } from "./middleware/rateLimit";

const app = express();
app.set("trust proxy", 1);
app.use(helmet());
app.use(
  cors({
    origin: env.frontendOrigin.split(",").map((s) => s.trim()),
    credentials: true,
  })
);
app.use(express.json({ limit: "100kb" }));
app.use(cookieParser());
app.use("/api", apiLimiter);

app.get("/api/health", async (_req: Request, res: Response) => {
  let database: "ok" | "unavailable" = "ok";
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch {
    database = "unavailable";
  }
  res.json({ status: "ok", database, time: new Date().toISOString() });
});

app.use("/api", registrationRouter);
app.use("/api/admin", adminRouter);

app.use((_req: Request, res: Response) => res.status(404).json({ error: "Not found" }));

// Central error handler: never leak internal details to clients.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  res.status(500).json({ error: "Something went wrong. Please try again." });
});

async function start() {
  if (!env.databaseUrl) {
    console.error(
      "ERROR: DATABASE_URL is not set. Copy backend/.env.example to backend/.env and set DATABASE_URL, then run: npx prisma migrate dev && npm run seed"
    );
    process.exit(1);
  }
  if (env.isProduction && !env.jwtSecret) {
    console.error("ERROR: JWT_SECRET must be set in production.");
    process.exit(1);
  }
  try {
    await prisma.$connect();
  } catch (err) {
    console.error("ERROR: Could not connect to the database. Check DATABASE_URL and that PostgreSQL is running.");
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  }
  app.listen(env.port, () => {
    console.log(`Backend listening on http://localhost:${env.port} (${env.nodeEnv})`);
    if (!env.turnstileSecretKey) console.log("Turnstile: not configured, captcha skipped (dev only).");
    if (!env.smsGatewayUrl) console.log("SMS gateway: not configured, OTP will be logged to console (dev only).");
  });
}

start();
