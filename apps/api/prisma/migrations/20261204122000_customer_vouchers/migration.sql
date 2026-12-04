-- Additive migration: Add Customer Voucher support to coupons table
ALTER TABLE "coupons"
  ADD COLUMN IF NOT EXISTS "is_voucher" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "assigned_customer_id" TEXT,
  ADD COLUMN IF NOT EXISTS "shared_at" TIMESTAMPTZ(6);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'coupons_assigned_customer_id_fkey'
  ) THEN
    ALTER TABLE "coupons"
      ADD CONSTRAINT "coupons_assigned_customer_id_fkey"
      FOREIGN KEY ("assigned_customer_id")
      REFERENCES "customer_profiles"("id")
      ON DELETE SET NULL
      ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "coupons_is_voucher_assigned_customer_id_idx"
  ON "coupons"("is_voucher", "assigned_customer_id");
