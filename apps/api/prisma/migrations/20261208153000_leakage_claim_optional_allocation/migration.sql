-- Allow delivery partners to submit pouch leakage photo proof even before
-- a vendor dispatch allocation has been logged for that date.
-- When an allocation is later logged, standalone claims auto-attach to it.

ALTER TABLE "leakage_claims"
  ALTER COLUMN "allocation_id" DROP NOT NULL;

ALTER TABLE "leakage_claims"
  DROP CONSTRAINT IF EXISTS "leakage_claims_allocation_id_fkey";

ALTER TABLE "leakage_claims"
  ADD CONSTRAINT "leakage_claims_allocation_id_fkey"
  FOREIGN KEY ("allocation_id") REFERENCES "vendor_boy_allocations"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
