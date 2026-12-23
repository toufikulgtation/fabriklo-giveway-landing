-- Fabriklo giveaway (2026-12-23): hardware-signal device matching so one
-- device gets one registration even across browsers / mobile numbers.
-- Additive only (nullable column); safe to run on the existing database.

-- AlterTable
ALTER TABLE "registrations" ADD COLUMN "device_signals" JSONB;
