-- Add city and assigned_vendor_id (Vendor / Warehouse) columns to delivery_zones

ALTER TABLE "delivery_zones"
  ADD COLUMN IF NOT EXISTS "city" TEXT,
  ADD COLUMN IF NOT EXISTS "assigned_vendor_id" TEXT;

CREATE INDEX IF NOT EXISTS "delivery_zones_city_idx"
  ON "delivery_zones"("city");

CREATE INDEX IF NOT EXISTS "delivery_zones_assigned_vendor_id_idx"
  ON "delivery_zones"("assigned_vendor_id");

DO $$
BEGIN
  ALTER TABLE "delivery_zones"
    ADD CONSTRAINT "delivery_zones_assigned_vendor_id_fkey"
    FOREIGN KEY ("assigned_vendor_id")
    REFERENCES "vendor_profiles"("id")
    ON DELETE SET NULL
    ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
