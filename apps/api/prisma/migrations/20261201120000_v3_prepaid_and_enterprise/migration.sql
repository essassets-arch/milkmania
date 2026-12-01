-- v3.0 Additive Migration: Prepaid Milk Saver Packs, Pincodes, Wishlist, FAQs, Refunds, Salaried Payroll & Handover Variance

-- 1. LedgerEntryType additive values
ALTER TYPE "LedgerEntryType" ADD VALUE IF NOT EXISTS 'PREPAID_PACK_PURCHASE';
ALTER TYPE "LedgerEntryType" ADD VALUE IF NOT EXISTS 'PREPAID_PACK_BONUS';
ALTER TYPE "LedgerEntryType" ADD VALUE IF NOT EXISTS 'REFUND_CREDIT';

-- 2. DeliveryBoyProfile additive columns
ALTER TABLE "delivery_boy_profiles"
  ADD COLUMN IF NOT EXISTS "pay_plan_type" TEXT NOT NULL DEFAULT 'PER_DELIVERY',
  ADD COLUMN IF NOT EXISTS "base_salary_minor" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "account_status" TEXT NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN IF NOT EXISTS "cash_limit_minor" INTEGER NOT NULL DEFAULT 0;

-- 3. CustomerMilkPlan frequency columns
ALTER TABLE "customer_milk_plans"
  ADD COLUMN IF NOT EXISTS "frequency" TEXT NOT NULL DEFAULT 'DAILY',
  ADD COLUMN IF NOT EXISTS "frequency_config_json" JSONB;

-- 4. AddonProduct catalogue & margin columns
ALTER TABLE "addon_products"
  ADD COLUMN IF NOT EXISTS "sku" TEXT,
  ADD COLUMN IF NOT EXISTS "barcode" TEXT,
  ADD COLUMN IF NOT EXISTS "mrp_minor" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "cost_price_minor" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "nutrition_info" TEXT,
  ADD COLUMN IF NOT EXISTS "shelf_life_days" INTEGER,
  ADD COLUMN IF NOT EXISTS "is_subscription_eligible" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "home_section" TEXT NOT NULL DEFAULT 'NONE';

-- 5. AddonOrder GST & delivery fee columns
ALTER TABLE "addon_orders"
  ADD COLUMN IF NOT EXISTS "gst_minor" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "delivery_fee_minor" INTEGER NOT NULL DEFAULT 0;

-- 6. OperationalRule business profile, maintenance mode, GST/delivery & cash cap
ALTER TABLE "operational_rules"
  ADD COLUMN IF NOT EXISTS "business_name" TEXT NOT NULL DEFAULT 'Organic HILLS™',
  ADD COLUMN IF NOT EXISTS "gst_number" TEXT,
  ADD COLUMN IF NOT EXISTS "fssai_number" TEXT,
  ADD COLUMN IF NOT EXISTS "maintenance_mode" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "default_gst_bps" INTEGER NOT NULL DEFAULT 500,
  ADD COLUMN IF NOT EXISTS "default_delivery_fee_minor" INTEGER NOT NULL DEFAULT 2500,
  ADD COLUMN IF NOT EXISTS "free_delivery_threshold_minor" INTEGER NOT NULL DEFAULT 50000,
  ADD COLUMN IF NOT EXISTS "global_cod_cash_limit_minor" INTEGER NOT NULL DEFAULT 1500000,
  ADD COLUMN IF NOT EXISTS "home_sections_json" JSONB;

-- 7. DeliverySalaryStatement salaried & adjustments
ALTER TABLE "delivery_salary_statements"
  ADD COLUMN IF NOT EXISTS "pay_plan_type" TEXT NOT NULL DEFAULT 'PER_DELIVERY',
  ADD COLUMN IF NOT EXISTS "base_salary_minor" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "payable_days" INTEGER NOT NULL DEFAULT 30,
  ADD COLUMN IF NOT EXISTS "working_days" INTEGER NOT NULL DEFAULT 30,
  ADD COLUMN IF NOT EXISTS "bonus_minor" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "advance_recovery_minor" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "shortage_deduction_minor" INTEGER NOT NULL DEFAULT 0;

-- 8. CodCashHandover declared vs verified variance
ALTER TABLE "cod_cash_handovers"
  ADD COLUMN IF NOT EXISTS "declared_minor" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "verified_minor" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "variance_minor" INTEGER NOT NULL DEFAULT 0;

-- 9. SupportTicket order-line complaint columns
ALTER TABLE "support_tickets"
  ADD COLUMN IF NOT EXISTS "order_id" TEXT,
  ADD COLUMN IF NOT EXISTS "order_item_id" TEXT,
  ADD COLUMN IF NOT EXISTS "complaint_reason" TEXT;

-- 10. PrepaidPackOffer
CREATE TABLE IF NOT EXISTS "prepaid_pack_offers" (
  "id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "subtitle" TEXT,
  "badge_text" TEXT,
  "litres_included" INTEGER NOT NULL,
  "unit_price_minor" INTEGER NOT NULL,
  "regular_price_minor" INTEGER NOT NULL,
  "offer_price_minor" INTEGER NOT NULL,
  "savings_minor" INTEGER NOT NULL,
  "validity_days" INTEGER NOT NULL DEFAULT 45,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  CONSTRAINT "prepaid_pack_offers_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "prepaid_pack_offers_is_active_sort_order_deleted_at_idx"
  ON "prepaid_pack_offers"("is_active", "sort_order", "deleted_at");

-- 11. CustomerPrepaidPurchase
CREATE TABLE IF NOT EXISTS "customer_prepaid_purchases" (
  "id" TEXT NOT NULL,
  "customer_id" TEXT NOT NULL,
  "offer_id" TEXT NOT NULL,
  "litres_included" INTEGER NOT NULL,
  "regular_price_minor" INTEGER NOT NULL,
  "offer_price_minor" INTEGER NOT NULL,
  "savings_minor" INTEGER NOT NULL,
  "payment_method" TEXT NOT NULL DEFAULT 'CASHFREE_ONLINE',
  "idempotency_key" TEXT,
  "purchased_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "customer_prepaid_purchases_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "customer_prepaid_purchases_offer_id_fkey"
    FOREIGN KEY ("offer_id") REFERENCES "prepaid_pack_offers"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "customer_prepaid_purchases_idempotency_key_key"
  ON "customer_prepaid_purchases"("idempotency_key");
CREATE INDEX IF NOT EXISTS "customer_prepaid_purchases_customer_id_purchased_at_idx"
  ON "customer_prepaid_purchases"("customer_id", "purchased_at" DESC);

-- 12. ServiceablePincode & PincodeWaitlist
CREATE TABLE IF NOT EXISTS "serviceable_pincodes" (
  "id" TEXT NOT NULL,
  "pincode" TEXT NOT NULL,
  "city" TEXT NOT NULL,
  "area_name" TEXT,
  "delivery_fee_minor" INTEGER,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "serviceable_pincodes_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "serviceable_pincodes_pincode_key" ON "serviceable_pincodes"("pincode");
CREATE INDEX IF NOT EXISTS "serviceable_pincodes_is_active_pincode_idx" ON "serviceable_pincodes"("is_active", "pincode");

CREATE TABLE IF NOT EXISTS "pincode_waitlist" (
  "id" TEXT NOT NULL,
  "pincode" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "full_name" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "pincode_waitlist_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "pincode_waitlist_pincode_created_at_idx" ON "pincode_waitlist"("pincode", "created_at" DESC);

-- 13. CustomerWishlist & BackInStockAlert
CREATE TABLE IF NOT EXISTS "customer_wishlists" (
  "id" TEXT NOT NULL,
  "customer_id" TEXT NOT NULL,
  "addon_product_id" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "customer_wishlists_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "customer_wishlists_customer_id_addon_product_id_key"
  ON "customer_wishlists"("customer_id", "addon_product_id");
CREATE INDEX IF NOT EXISTS "customer_wishlists_customer_id_idx" ON "customer_wishlists"("customer_id");

CREATE TABLE IF NOT EXISTS "back_in_stock_alerts" (
  "id" TEXT NOT NULL,
  "addon_product_id" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "notified_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "back_in_stock_alerts_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "back_in_stock_alerts_addon_product_id_notified_at_idx"
  ON "back_in_stock_alerts"("addon_product_id", "notified_at");

-- 14. FaqItem
CREATE TABLE IF NOT EXISTS "faq_items" (
  "id" TEXT NOT NULL,
  "category" TEXT NOT NULL DEFAULT 'General',
  "question" TEXT NOT NULL,
  "answer" TEXT NOT NULL,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "faq_items_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "faq_items_is_active_sort_order_idx" ON "faq_items"("is_active", "sort_order");

-- 15. RefundRecord
CREATE TABLE IF NOT EXISTS "refund_records" (
  "id" TEXT NOT NULL,
  "customer_id" TEXT NOT NULL,
  "order_id" TEXT,
  "ticket_id" TEXT,
  "amount_minor" INTEGER NOT NULL,
  "destination" TEXT NOT NULL DEFAULT 'WALLET',
  "reason" TEXT NOT NULL,
  "approved_by_user_id" TEXT NOT NULL,
  "ledger_entry_id" TEXT,
  "idempotency_key" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "refund_records_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "refund_records_idempotency_key_key" ON "refund_records"("idempotency_key");
CREATE INDEX IF NOT EXISTS "refund_records_customer_id_created_at_idx" ON "refund_records"("customer_id", "created_at" DESC);
CREATE INDEX IF NOT EXISTS "refund_records_order_id_idx" ON "refund_records"("order_id");
