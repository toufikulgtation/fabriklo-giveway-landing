-- Fabriklo giveaway rule change (2026-12-22):
-- registration is unlimited, winners are selected by draw.
-- Adds T-shirt size + winner fields, drops slot counters.

-- CreateEnum
CREATE TYPE "ShirtSize" AS ENUM ('M', 'L', 'XL', 'XXL');

-- AlterTable: registrations
ALTER TABLE "registrations"
  ADD COLUMN "size" "ShirtSize",
  ADD COLUMN "is_winner" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "winner_at" TIMESTAMP(3),
  ADD COLUMN "draw_batch" TEXT;

-- Any legacy waitlisted rows become confirmed entries in the draw.
UPDATE "registrations" SET "status" = 'confirmed' WHERE "status" = 'waitlisted';

-- CreateIndex
CREATE INDEX "registrations_is_winner_idx" ON "registrations"("is_winner");

-- AlterTable: campaigns (slot cap removed)
ALTER TABLE "campaigns" DROP COLUMN "total_slots", DROP COLUMN "confirmed_count";
