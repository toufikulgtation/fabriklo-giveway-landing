import dotenv from "dotenv";

dotenv.config();
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const title = process.env.CAMPAIGN_TITLE ?? "Giveaway Campaign";

  const existing = await prisma.campaign.findFirst({ where: { isActive: true } });
  if (!existing) {
    const campaign = await prisma.campaign.create({ data: { title, isActive: true } });
    console.log(`Campaign created: #${campaign.id} "${campaign.title}" (unlimited registration, winners by draw)`);
  } else {
    console.log(`Active campaign already exists: #${existing.id} "${existing.title}"`);
  }

  const email = (process.env.ADMIN_EMAIL ?? "admin@example.com").toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? "";
  if (!password) {
    console.log("ADMIN_PASSWORD not set: skipping admin user creation.");
    return;
  }
  const passwordHash = await bcrypt.hash(password, 12);
  const admin = await prisma.adminUser.upsert({
    where: { email },
    update: { passwordHash },
    create: { email, passwordHash },
  });
  console.log(`Admin user ready: ${admin.email}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
