-- Phase 2: Commerce, Open Storefront, Coupons, OTP Auth & Cashfree Payment Gateway (Additive Migration)

CREATE TYPE "ProductCategory" AS ENUM ('MILK', 'DAIRY', 'VEGETABLES', 'FRUITS', 'SEASONAL');
CREATE TYPE "PaymentMethod" AS ENUM ('CASHFREE_ONLINE', 'COD', 'PARTIAL_COD');
CREATE TYPE "PaymentGatewayStatus" AS ENUM ('PENDING', 'PAID', 'PARTIALLY_PAID', 'FAILED', 'REFUNDED');
CREATE TYPE "CouponType" AS ENUM ('PERCENTAGE', 'FLAT_MINOR');

ALTER TABLE "addon_products"
  ADD COLUMN "category" "ProductCategory" NOT NULL DEFAULT 'DAIRY',
  ADD COLUMN "allow_cod" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "allow_partial_cod" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "partial_cod_bps" INTEGER NOT NULL DEFAULT 2000 CHECK ("partial_cod_bps" >= 0 AND "partial_cod_bps" <= 10000),
  ADD COLUMN "min_order_qty" INTEGER NOT NULL DEFAULT 1 CHECK ("min_order_qty" >= 1),
  ADD COLUMN "min_order_amount_minor" INTEGER NOT NULL DEFAULT 0 CHECK ("min_order_amount_minor" >= 0);

DROP INDEX IF EXISTS "addon_products_is_active_sort_order_deleted_at_idx";
CREATE INDEX "addon_products_is_active_category_sort_order_deleted_at_idx"
  ON "addon_products"("is_active", "category", "sort_order", "deleted_at");

ALTER TABLE "addon_orders"
  ADD COLUMN "subtotal_minor" INTEGER NOT NULL DEFAULT 0 CHECK ("subtotal_minor" >= 0),
  ADD COLUMN "discount_minor" INTEGER NOT NULL DEFAULT 0 CHECK ("discount_minor" >= 0),
  ADD COLUMN "coupon_code" TEXT,
  ADD COLUMN "payment_method" "PaymentMethod" NOT NULL DEFAULT 'COD',
  ADD COLUMN "payment_gateway_status" "PaymentGatewayStatus" NOT NULL DEFAULT 'PENDING',
  ADD COLUMN "online_payable_minor" INTEGER NOT NULL DEFAULT 0 CHECK ("online_payable_minor" >= 0),
  ADD COLUMN "cod_payable_minor" INTEGER NOT NULL DEFAULT 0 CHECK ("cod_payable_minor" >= 0),
  ADD COLUMN "gateway_order_id" TEXT,
  ADD COLUMN "gateway_payment_session_id" TEXT;

CREATE UNIQUE INDEX "addon_orders_gateway_order_id_key" ON "addon_orders"("gateway_order_id");

CREATE TABLE "coupons" (
  "id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "description" TEXT,
  "type" "CouponType" NOT NULL,
  "value" INTEGER NOT NULL CHECK ("value" > 0),
  "min_order_minor" INTEGER NOT NULL DEFAULT 0 CHECK ("min_order_minor" >= 0),
  "max_discount_minor" INTEGER CHECK ("max_discount_minor" IS NULL OR "max_discount_minor" >= 0),
  "usage_limit" INTEGER CHECK ("usage_limit" IS NULL OR "usage_limit" >= 1),
  "used_count" INTEGER NOT NULL DEFAULT 0 CHECK ("used_count" >= 0),
  "starts_at" TIMESTAMPTZ(6),
  "ends_at" TIMESTAMPTZ(6),
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "coupons_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "coupons_code_key" ON "coupons"("code");
CREATE INDEX "coupons_is_active_code_idx" ON "coupons"("is_active", "code");

CREATE TABLE "otp_verifications" (
  "id" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "code_hash" TEXT NOT NULL,
  "channel" TEXT NOT NULL DEFAULT 'WHATSAPP',
  "expires_at" TIMESTAMPTZ(6) NOT NULL,
  "consumed_at" TIMESTAMPTZ(6),
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "otp_verifications_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "otp_verifications_phone_created_at_idx" ON "otp_verifications"("phone", "created_at" DESC);

CREATE TABLE "payment_transactions" (
  "id" TEXT NOT NULL,
  "order_id" TEXT NOT NULL,
  "customer_id" TEXT NOT NULL,
  "gateway" TEXT NOT NULL DEFAULT 'CASHFREE',
  "gateway_order_id" TEXT NOT NULL,
  "gateway_payment_id" TEXT,
  "amount_minor" INTEGER NOT NULL CHECK ("amount_minor" >= 0),
  "status" "PaymentGatewayStatus" NOT NULL DEFAULT 'PENDING',
  "raw_webhook_json" JSONB,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "payment_transactions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "payment_transactions_gateway_order_id_key" ON "payment_transactions"("gateway_order_id");
CREATE INDEX "payment_transactions_order_id_idx" ON "payment_transactions"("order_id");
CREATE INDEX "payment_transactions_customer_id_created_at_idx" ON "payment_transactions"("customer_id", "created_at" DESC);

ALTER TABLE "payment_transactions"
  ADD CONSTRAINT "payment_transactions_order_id_fkey"
    FOREIGN KEY ("order_id") REFERENCES "addon_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "payment_transactions_customer_id_fkey"
    FOREIGN KEY ("customer_id") REFERENCES "customer_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
