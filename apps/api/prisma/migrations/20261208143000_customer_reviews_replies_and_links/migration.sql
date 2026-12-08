-- Customer reviews: Super Admin official replies, default pending moderation for new rows,
-- and safe foreign-key links to addon_orders and addon_products.

ALTER TABLE "customer_reviews"
  ALTER COLUMN "is_approved" SET DEFAULT false,
  ADD COLUMN IF NOT EXISTS "admin_reply" TEXT,
  ADD COLUMN IF NOT EXISTS "replied_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "replied_by_user_id" TEXT;

-- Clean any orphaned legacy references before adding foreign keys
UPDATE "customer_reviews"
SET "addon_order_id" = NULL
WHERE "addon_order_id" IS NOT NULL
  AND "addon_order_id" NOT IN (SELECT "id" FROM "addon_orders");

UPDATE "customer_reviews"
SET "addon_product_id" = NULL
WHERE "addon_product_id" IS NOT NULL
  AND "addon_product_id" NOT IN (SELECT "id" FROM "addon_products");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'customer_reviews_addon_order_id_fkey'
  ) THEN
    ALTER TABLE "customer_reviews"
      ADD CONSTRAINT "customer_reviews_addon_order_id_fkey"
      FOREIGN KEY ("addon_order_id") REFERENCES "addon_orders"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'customer_reviews_addon_product_id_fkey'
  ) THEN
    ALTER TABLE "customer_reviews"
      ADD CONSTRAINT "customer_reviews_addon_product_id_fkey"
      FOREIGN KEY ("addon_product_id") REFERENCES "addon_products"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'customer_reviews_replied_by_user_id_fkey'
  ) THEN
    ALTER TABLE "customer_reviews"
      ADD CONSTRAINT "customer_reviews_replied_by_user_id_fkey"
      FOREIGN KEY ("replied_by_user_id") REFERENCES "users"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "customer_reviews_addon_product_id_is_approved_created_at_idx"
  ON "customer_reviews"("addon_product_id", "is_approved", "created_at" DESC);

CREATE INDEX IF NOT EXISTS "customer_reviews_addon_order_id_idx"
  ON "customer_reviews"("addon_order_id");
