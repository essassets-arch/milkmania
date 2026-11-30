-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('SUPER_ADMIN', 'FINANCE', 'DELIVERY_BOY', 'CONSUMER');

-- CreateEnum
CREATE TYPE "CustomerApprovalStatus" AS ENUM ('PENDING_APPROVAL', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "CustomerSubmissionSource" AS ENUM ('SELF_REGISTERED', 'DELIVERY_BOY', 'SUPER_ADMIN');

-- CreateEnum
CREATE TYPE "DeliveryStatus" AS ENUM ('SCHEDULED', 'DELIVERED', 'SKIPPED_LEAVE', 'MISSED');

-- CreateEnum
CREATE TYPE "P2pPaymentStatus" AS ENUM ('PENDING_REVIEW', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "LedgerEntryType" AS ENUM ('MILK_CHARGE', 'ADDON_ORDER_CHARGE', 'P2P_PAYMENT_CREDIT', 'PAYMENT_REVERSAL_DEBIT', 'MANUAL_ADJUSTMENT_CREDIT', 'MANUAL_ADJUSTMENT_DEBIT');

-- CreateEnum
CREATE TYPE "LedgerDirection" AS ENUM ('DEBIT', 'CREDIT');

-- CreateEnum
CREATE TYPE "AddonOrderStatus" AS ENUM ('PLACED', 'CONFIRMED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "role" "UserRole" NOT NULL,
    "full_name" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "failed_login_attempts" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(6),
    "last_login_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_sessions" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "family_id" TEXT NOT NULL,
    "refresh_token_hash" TEXT NOT NULL,
    "client_type" TEXT NOT NULL,
    "user_agent" TEXT,
    "ip_address" TEXT,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "last_used_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),
    "revoke_reason" TEXT,
    "replaced_by_id" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "delivery_boy_profiles" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "employee_code" TEXT,
    "vehicle_type" TEXT,
    "vehicle_number" TEXT,
    "license_number" TEXT,
    "notes" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "delivery_boy_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "delivery_zones" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT '#0E7A3E',
    "geo_json_polygon" JSONB NOT NULL,
    "min_lat" DOUBLE PRECISION NOT NULL,
    "max_lat" DOUBLE PRECISION NOT NULL,
    "min_lng" DOUBLE PRECISION NOT NULL,
    "max_lng" DOUBLE PRECISION NOT NULL,
    "assigned_delivery_boy_id" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "delivery_zones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_profiles" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "address_line" TEXT NOT NULL,
    "landmark" TEXT,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "approval_status" "CustomerApprovalStatus" NOT NULL DEFAULT 'PENDING_APPROVAL',
    "submission_source" "CustomerSubmissionSource" NOT NULL,
    "submitted_by_user_id" TEXT,
    "approved_by_user_id" TEXT,
    "approved_at" TIMESTAMPTZ(6),
    "rejection_reason" TEXT,
    "zone_id" TEXT,
    "assigned_delivery_boy_id" TEXT,
    "balance_minor" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "customer_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "milk_pouches" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "volume_ml" INTEGER NOT NULL,
    "price_minor" INTEGER NOT NULL,
    "description" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "milk_pouches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_milk_plans" (
    "id" TEXT NOT NULL,
    "customer_id" TEXT NOT NULL,
    "milk_pouch_id" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "customer_milk_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "milk_calendar_overrides" (
    "id" TEXT NOT NULL,
    "customer_id" TEXT NOT NULL,
    "override_date" DATE NOT NULL,
    "milk_pouch_id" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "milk_calendar_overrides_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_leave_ranges" (
    "id" TEXT NOT NULL,
    "customer_id" TEXT NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "reason" TEXT,
    "is_cancelled" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "customer_leave_ranges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "daily_delivery_records" (
    "id" TEXT NOT NULL,
    "delivery_date" DATE NOT NULL,
    "customer_id" TEXT NOT NULL,
    "delivery_boy_id" TEXT NOT NULL,
    "milk_pouch_id" TEXT NOT NULL,
    "pouch_name_snapshot" TEXT NOT NULL,
    "volume_ml_snapshot" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit_price_minor" INTEGER NOT NULL,
    "total_amount_minor" INTEGER NOT NULL,
    "status" "DeliveryStatus" NOT NULL DEFAULT 'SCHEDULED',
    "delivered_at" TIMESTAMPTZ(6),
    "is_billed" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "daily_delivery_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "incoming_milk_supplies" (
    "id" TEXT NOT NULL,
    "supply_date" DATE NOT NULL,
    "supplier_name" TEXT NOT NULL,
    "volume_ml" INTEGER NOT NULL,
    "fat_percent" DECIMAL(4,2),
    "cost_minor" INTEGER NOT NULL,
    "notes" TEXT,
    "recorded_by_user_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "incoming_milk_supplies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "p2p_payment_submissions" (
    "id" TEXT NOT NULL,
    "customer_id" TEXT NOT NULL,
    "amount_minor" INTEGER NOT NULL,
    "reference_note" TEXT,
    "screenshot_file_key" TEXT NOT NULL,
    "screenshot_mime_type" TEXT NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "status" "P2pPaymentStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
    "reviewed_by_user_id" TEXT,
    "reviewed_at" TIMESTAMPTZ(6),
    "review_reason" TEXT,
    "is_overridden" BOOLEAN NOT NULL DEFAULT false,
    "original_status" "P2pPaymentStatus",
    "overridden_by_user_id" TEXT,
    "overridden_at" TIMESTAMPTZ(6),
    "override_reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "p2p_payment_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ledger_entries" (
    "id" TEXT NOT NULL,
    "customer_id" TEXT NOT NULL,
    "entry_type" "LedgerEntryType" NOT NULL,
    "direction" "LedgerDirection" NOT NULL,
    "amount_minor" INTEGER NOT NULL,
    "balance_after_minor" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "reference_date" DATE,
    "p2p_payment_id" TEXT,
    "addon_order_id" TEXT,
    "daily_delivery_record_id" TEXT,
    "created_by_user_id" TEXT NOT NULL,
    "idempotency_key" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ledger_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "addon_products" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unit_label" TEXT NOT NULL,
    "description" TEXT,
    "price_minor" INTEGER NOT NULL,
    "stock_qty" INTEGER NOT NULL DEFAULT 0,
    "image_url" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "addon_products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "promo_banners" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "subtitle" TEXT,
    "image_url" TEXT,
    "target_product_id" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "display_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "promo_banners_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "addon_orders" (
    "id" TEXT NOT NULL,
    "order_number" TEXT NOT NULL,
    "customer_id" TEXT NOT NULL,
    "total_amount_minor" INTEGER NOT NULL,
    "delivery_address" TEXT NOT NULL,
    "delivery_note" TEXT,
    "status" "AddonOrderStatus" NOT NULL DEFAULT 'PLACED',
    "idempotency_key" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "addon_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "addon_order_items" (
    "id" TEXT NOT NULL,
    "addon_order_id" TEXT NOT NULL,
    "addon_product_id" TEXT NOT NULL,
    "product_name_snapshot" TEXT NOT NULL,
    "unit_label_snapshot" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit_price_minor" INTEGER NOT NULL,
    "line_total_minor" INTEGER NOT NULL,

    CONSTRAINT "addon_order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL,
    "actor_user_id" TEXT,
    "actor_role" "UserRole",
    "action" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT,
    "before_json" JSONB,
    "after_json" JSONB,
    "metadata_json" JSONB,
    "reason" TEXT,
    "ip_address" TEXT,
    "user_agent" TEXT,
    "request_id" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "users_role_is_active_deleted_at_idx" ON "users"("role", "is_active", "deleted_at");

-- CreateIndex
CREATE INDEX "users_phone_deleted_at_idx" ON "users"("phone", "deleted_at");

-- CreateIndex
CREATE INDEX "users_email_deleted_at_idx" ON "users"("email", "deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "user_sessions_refresh_token_hash_key" ON "user_sessions"("refresh_token_hash");

-- CreateIndex
CREATE INDEX "user_sessions_user_id_revoked_at_idx" ON "user_sessions"("user_id", "revoked_at");

-- CreateIndex
CREATE INDEX "user_sessions_family_id_idx" ON "user_sessions"("family_id");

-- CreateIndex
CREATE INDEX "user_sessions_expires_at_idx" ON "user_sessions"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_boy_profiles_user_id_key" ON "delivery_boy_profiles"("user_id");

-- CreateIndex
CREATE INDEX "delivery_boy_profiles_is_active_deleted_at_idx" ON "delivery_boy_profiles"("is_active", "deleted_at");

-- CreateIndex
CREATE INDEX "delivery_zones_is_active_deleted_at_idx" ON "delivery_zones"("is_active", "deleted_at");

-- CreateIndex
CREATE INDEX "delivery_zones_assigned_delivery_boy_id_idx" ON "delivery_zones"("assigned_delivery_boy_id");

-- CreateIndex
CREATE INDEX "delivery_zones_min_lat_max_lat_min_lng_max_lng_idx" ON "delivery_zones"("min_lat", "max_lat", "min_lng", "max_lng");

-- CreateIndex
CREATE UNIQUE INDEX "customer_profiles_user_id_key" ON "customer_profiles"("user_id");

-- CreateIndex
CREATE INDEX "customer_profiles_approval_status_deleted_at_created_at_idx" ON "customer_profiles"("approval_status", "deleted_at", "created_at" DESC);

-- CreateIndex
CREATE INDEX "customer_profiles_assigned_delivery_boy_id_approval_status__idx" ON "customer_profiles"("assigned_delivery_boy_id", "approval_status", "deleted_at");

-- CreateIndex
CREATE INDEX "customer_profiles_zone_id_deleted_at_idx" ON "customer_profiles"("zone_id", "deleted_at");

-- CreateIndex
CREATE INDEX "customer_profiles_submitted_by_user_id_created_at_idx" ON "customer_profiles"("submitted_by_user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "milk_pouches_is_active_sort_order_deleted_at_idx" ON "milk_pouches"("is_active", "sort_order", "deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "customer_milk_plans_customer_id_milk_pouch_id_key" ON "customer_milk_plans"("customer_id", "milk_pouch_id");

-- CreateIndex
CREATE INDEX "milk_calendar_overrides_customer_id_override_date_idx" ON "milk_calendar_overrides"("customer_id", "override_date");

-- CreateIndex
CREATE UNIQUE INDEX "milk_calendar_overrides_customer_id_override_date_milk_pouc_key" ON "milk_calendar_overrides"("customer_id", "override_date", "milk_pouch_id");

-- CreateIndex
CREATE INDEX "customer_leave_ranges_customer_id_is_cancelled_start_date_e_idx" ON "customer_leave_ranges"("customer_id", "is_cancelled", "start_date", "end_date");

-- CreateIndex
CREATE INDEX "daily_delivery_records_delivery_boy_id_delivery_date_status_idx" ON "daily_delivery_records"("delivery_boy_id", "delivery_date", "status");

-- CreateIndex
CREATE INDEX "daily_delivery_records_customer_id_delivery_date_idx" ON "daily_delivery_records"("customer_id", "delivery_date");

-- CreateIndex
CREATE UNIQUE INDEX "daily_delivery_records_delivery_date_customer_id_milk_pouch_key" ON "daily_delivery_records"("delivery_date", "customer_id", "milk_pouch_id");

-- CreateIndex
CREATE INDEX "incoming_milk_supplies_supply_date_deleted_at_idx" ON "incoming_milk_supplies"("supply_date" DESC, "deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "p2p_payment_submissions_idempotency_key_key" ON "p2p_payment_submissions"("idempotency_key");

-- CreateIndex
CREATE INDEX "p2p_payment_submissions_customer_id_created_at_idx" ON "p2p_payment_submissions"("customer_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "p2p_payment_submissions_status_created_at_idx" ON "p2p_payment_submissions"("status", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "ledger_entries_idempotency_key_key" ON "ledger_entries"("idempotency_key");

-- CreateIndex
CREATE INDEX "ledger_entries_customer_id_created_at_idx" ON "ledger_entries"("customer_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "addon_products_is_active_sort_order_deleted_at_idx" ON "addon_products"("is_active", "sort_order", "deleted_at");

-- CreateIndex
CREATE INDEX "promo_banners_is_active_display_order_deleted_at_idx" ON "promo_banners"("is_active", "display_order", "deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "addon_orders_order_number_key" ON "addon_orders"("order_number");

-- CreateIndex
CREATE UNIQUE INDEX "addon_orders_idempotency_key_key" ON "addon_orders"("idempotency_key");

-- CreateIndex
CREATE INDEX "addon_orders_customer_id_created_at_idx" ON "addon_orders"("customer_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "addon_orders_status_created_at_idx" ON "addon_orders"("status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "addon_order_items_addon_order_id_idx" ON "addon_order_items"("addon_order_id");

-- CreateIndex
CREATE INDEX "audit_logs_entity_type_entity_id_created_at_idx" ON "audit_logs"("entity_type", "entity_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "audit_logs_actor_user_id_created_at_idx" ON "audit_logs"("actor_user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "audit_logs_action_created_at_idx" ON "audit_logs"("action", "created_at" DESC);

-- CreateIndex
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs"("created_at" DESC);

-- AddForeignKey
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_boy_profiles" ADD CONSTRAINT "delivery_boy_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_zones" ADD CONSTRAINT "delivery_zones_assigned_delivery_boy_id_fkey" FOREIGN KEY ("assigned_delivery_boy_id") REFERENCES "delivery_boy_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_profiles" ADD CONSTRAINT "customer_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_profiles" ADD CONSTRAINT "customer_profiles_submitted_by_user_id_fkey" FOREIGN KEY ("submitted_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_profiles" ADD CONSTRAINT "customer_profiles_approved_by_user_id_fkey" FOREIGN KEY ("approved_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_profiles" ADD CONSTRAINT "customer_profiles_zone_id_fkey" FOREIGN KEY ("zone_id") REFERENCES "delivery_zones"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_profiles" ADD CONSTRAINT "customer_profiles_assigned_delivery_boy_id_fkey" FOREIGN KEY ("assigned_delivery_boy_id") REFERENCES "delivery_boy_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_milk_plans" ADD CONSTRAINT "customer_milk_plans_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customer_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_milk_plans" ADD CONSTRAINT "customer_milk_plans_milk_pouch_id_fkey" FOREIGN KEY ("milk_pouch_id") REFERENCES "milk_pouches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "milk_calendar_overrides" ADD CONSTRAINT "milk_calendar_overrides_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customer_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "milk_calendar_overrides" ADD CONSTRAINT "milk_calendar_overrides_milk_pouch_id_fkey" FOREIGN KEY ("milk_pouch_id") REFERENCES "milk_pouches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_leave_ranges" ADD CONSTRAINT "customer_leave_ranges_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customer_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_delivery_records" ADD CONSTRAINT "daily_delivery_records_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customer_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_delivery_records" ADD CONSTRAINT "daily_delivery_records_delivery_boy_id_fkey" FOREIGN KEY ("delivery_boy_id") REFERENCES "delivery_boy_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_delivery_records" ADD CONSTRAINT "daily_delivery_records_milk_pouch_id_fkey" FOREIGN KEY ("milk_pouch_id") REFERENCES "milk_pouches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incoming_milk_supplies" ADD CONSTRAINT "incoming_milk_supplies_recorded_by_user_id_fkey" FOREIGN KEY ("recorded_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "p2p_payment_submissions" ADD CONSTRAINT "p2p_payment_submissions_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customer_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "p2p_payment_submissions" ADD CONSTRAINT "p2p_payment_submissions_reviewed_by_user_id_fkey" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "p2p_payment_submissions" ADD CONSTRAINT "p2p_payment_submissions_overridden_by_user_id_fkey" FOREIGN KEY ("overridden_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customer_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_p2p_payment_id_fkey" FOREIGN KEY ("p2p_payment_id") REFERENCES "p2p_payment_submissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_addon_order_id_fkey" FOREIGN KEY ("addon_order_id") REFERENCES "addon_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_daily_delivery_record_id_fkey" FOREIGN KEY ("daily_delivery_record_id") REFERENCES "daily_delivery_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promo_banners" ADD CONSTRAINT "promo_banners_target_product_id_fkey" FOREIGN KEY ("target_product_id") REFERENCES "addon_products"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "addon_orders" ADD CONSTRAINT "addon_orders_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customer_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "addon_order_items" ADD CONSTRAINT "addon_order_items_addon_order_id_fkey" FOREIGN KEY ("addon_order_id") REFERENCES "addon_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "addon_order_items" ADD CONSTRAINT "addon_order_items_addon_product_id_fkey" FOREIGN KEY ("addon_product_id") REFERENCES "addon_products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Partial unique indexes (soft-delete safe)
CREATE UNIQUE INDEX "uniq_users_active_phone" ON "users" ("phone") WHERE "deleted_at" IS NULL;
CREATE UNIQUE INDEX "uniq_users_active_email" ON "users" (LOWER("email")) WHERE "email" IS NOT NULL AND "deleted_at" IS NULL;
CREATE UNIQUE INDEX "uniq_delivery_boys_active_code" ON "delivery_boy_profiles" ("employee_code") WHERE "employee_code" IS NOT NULL AND "deleted_at" IS NULL;
CREATE UNIQUE INDEX "uniq_delivery_zones_active_name" ON "delivery_zones" (LOWER("name")) WHERE "deleted_at" IS NULL;
CREATE UNIQUE INDEX "uniq_milk_pouches_active_name" ON "milk_pouches" (LOWER("name")) WHERE "deleted_at" IS NULL;
CREATE UNIQUE INDEX "uniq_addon_products_active_name" ON "addon_products" (LOWER("name")) WHERE "deleted_at" IS NULL;

-- Domain & Financial CHECK constraints
ALTER TABLE "delivery_zones"
  ADD CONSTRAINT "chk_delivery_zones_bbox" CHECK (
    "min_lat" <= "max_lat" AND "min_lng" <= "max_lng" AND
    "min_lat" >= -90 AND "max_lat" <= 90 AND
    "min_lng" >= -180 AND "max_lng" <= 180
  );

ALTER TABLE "customer_profiles"
  ADD CONSTRAINT "chk_customer_profiles_coords" CHECK (
    ("latitude" IS NULL OR ("latitude" >= -90 AND "latitude" <= 90)) AND
    ("longitude" IS NULL OR ("longitude" >= -180 AND "longitude" <= 180))
  );

ALTER TABLE "milk_pouches"
  ADD CONSTRAINT "chk_milk_pouches_positive" CHECK (
    "volume_ml" > 0 AND "price_minor" >= 0 AND "sort_order" >= 0
  );

ALTER TABLE "customer_milk_plans"
  ADD CONSTRAINT "chk_customer_milk_plans_qty" CHECK ("quantity" >= 0);

ALTER TABLE "milk_calendar_overrides"
  ADD CONSTRAINT "chk_milk_calendar_overrides_qty" CHECK ("quantity" >= 0);

ALTER TABLE "customer_leave_ranges"
  ADD CONSTRAINT "chk_customer_leave_ranges_dates" CHECK ("start_date" <= "end_date");

ALTER TABLE "daily_delivery_records"
  ADD CONSTRAINT "chk_daily_delivery_records_math" CHECK (
    "quantity" > 0 AND "volume_ml_snapshot" > 0 AND
    "unit_price_minor" >= 0 AND "total_amount_minor" = "unit_price_minor" * "quantity"
  );

ALTER TABLE "incoming_milk_supplies"
  ADD CONSTRAINT "chk_incoming_milk_supplies_vals" CHECK (
    "volume_ml" > 0 AND "cost_minor" >= 0 AND
    ("fat_percent" IS NULL OR ("fat_percent" >= 0 AND "fat_percent" <= 100))
  );

ALTER TABLE "p2p_payment_submissions"
  ADD CONSTRAINT "chk_p2p_payment_amount" CHECK ("amount_minor" > 0);

ALTER TABLE "ledger_entries"
  ADD CONSTRAINT "chk_ledger_entries_vals" CHECK ("amount_minor" > 0);

ALTER TABLE "addon_products"
  ADD CONSTRAINT "chk_addon_products_vals" CHECK (
    "price_minor" >= 0 AND "stock_qty" >= 0 AND "sort_order" >= 0
  );

ALTER TABLE "promo_banners"
  ADD CONSTRAINT "chk_promo_banners_order" CHECK ("display_order" >= 0);

ALTER TABLE "addon_orders"
  ADD CONSTRAINT "chk_addon_orders_total" CHECK ("total_amount_minor" > 0);

ALTER TABLE "addon_order_items"
  ADD CONSTRAINT "chk_addon_order_items_math" CHECK (
    "quantity" > 0 AND "unit_price_minor" >= 0 AND
    "line_total_minor" >= 0 AND "line_total_minor" = "unit_price_minor" * "quantity"
  );
