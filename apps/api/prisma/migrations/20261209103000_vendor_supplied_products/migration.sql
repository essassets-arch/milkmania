-- Multi-product vendor supply catalog (Milk, Desi Ghee, Vegetables, Fruits, Seasonal Fruits, Dairy, Other)
-- Stores each vendor's supplied items with pack weight/unit label and wholesale price in integer paise.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'VendorProductCategory') THEN
    CREATE TYPE "VendorProductCategory" AS ENUM (
      'MILK',
      'GHEE',
      'VEGETABLES',
      'FRUITS',
      'SEASONAL_FRUITS',
      'DAIRY',
      'OTHER'
    );
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "vendor_supplied_products" (
  "id" TEXT NOT NULL,
  "vendor_id" TEXT NOT NULL,
  "category" "VendorProductCategory" NOT NULL,
  "product_name" TEXT NOT NULL,
  "weight_label" TEXT NOT NULL,
  "price_minor" INTEGER NOT NULL,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "vendor_supplied_products_pkey" PRIMARY KEY ("id")
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'vendor_supplied_products_vendor_id_fkey'
  ) THEN
    ALTER TABLE "vendor_supplied_products"
      ADD CONSTRAINT "vendor_supplied_products_vendor_id_fkey"
      FOREIGN KEY ("vendor_id") REFERENCES "vendor_profiles"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "vendor_supplied_products_vendor_id_category_sort_order_idx"
  ON "vendor_supplied_products"("vendor_id", "category", "sort_order");
