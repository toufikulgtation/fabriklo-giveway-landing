import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function createClient(): PrismaClient {
  try {
    return new PrismaClient();
  } catch {
    console.error(
      'ERROR: Prisma client is not generated yet. Run "npx prisma generate" (and set DATABASE_URL in backend/.env) before starting the backend.'
    );
    process.exit(1);
  }
}

export const prisma = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
