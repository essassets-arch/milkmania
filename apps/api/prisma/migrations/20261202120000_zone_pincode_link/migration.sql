-- Additive migration: link ServiceablePincode -> DeliveryZone and store CustomerProfile.pincode
ALTER TABLE "serviceable_pincodes"
  ADD COLUMN IF NOT EXISTS "zone_id" TEXT;

ALTER TABLE "customer_profiles"
  ADD COLUMN IF NOT EXISTS "pincode" TEXT;

CREATE INDEX IF NOT EXISTS "serviceable_pincodes_zone_id_idx"
  ON "serviceable_pincodes"("zone_id");

CREATE INDEX IF NOT EXISTS "customer_profiles_pincode_idx"
  ON "customer_profiles"("pincode");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'serviceable_pincodes_zone_id_fkey'
  ) THEN
    ALTER TABLE "serviceable_pincodes"
      ADD CONSTRAINT "serviceable_pincodes_zone_id_fkey"
      FOREIGN KEY ("zone_id") REFERENCES "delivery_zones"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
