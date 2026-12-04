-- Additive migration: Add exact allocated_volume_ml (millilitres) to vendor_boy_allocations
ALTER TABLE "vendor_boy_allocations"
  ADD COLUMN IF NOT EXISTS "allocated_volume_ml" INTEGER NOT NULL DEFAULT 0;

-- Backfill existing allocations assuming 1000 ml per pouch where volume was not yet recorded
UPDATE "vendor_boy_allocations"
SET "allocated_volume_ml" = "allocated_pouches" * 1000
WHERE "allocated_volume_ml" = 0 AND "allocated_pouches" > 0;
