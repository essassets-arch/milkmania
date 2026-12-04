-- Additive migration: add dairy/farm location fields to vendor_profiles
ALTER TABLE "vendor_profiles"
  ADD COLUMN IF NOT EXISTS "location_address" TEXT,
  ADD COLUMN IF NOT EXISTS "latitude" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "longitude" DOUBLE PRECISION;
