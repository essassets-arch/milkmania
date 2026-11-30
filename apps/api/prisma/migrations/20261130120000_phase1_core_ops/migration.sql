-- Phase 1 Core Daily Operations Migration (Additive, Zero Data Loss)

-- Extend UserRole enum
ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'VENDOR';
ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'STAFF';

-- Create new enums
CREATE TYPE "SalaryMode" AS ENUM ('PER_LITRE', 'PERCENTAGE');
CREATE TYPE "LeakageClaimStatus" AS ENUM ('PENDING_REVIEW', 'APPROVED', 'REJECTED');
CREATE TYPE "CodSourceType" AS ENUM ('MILK_BILL', 'PRODUCT_ORDER');
CREATE TYPE "SalaryStatementStatus" AS ENUM ('DRAFT', 'APPROVED', 'PAID');

-- Alter delivery_boy_profiles: add salary configuration
ALTER TABLE "delivery_boy_profiles"
  ADD COLUMN "salary_mode" "SalaryMode" NOT NULL DEFAULT 'PER_LITRE',
  ADD COLUMN "rate_per_litre_minor" INTEGER NOT NULL DEFAULT 1200,
  ADD COLUMN "commission_bps" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "delivery_boy_profiles"
  ADD CONSTRAINT "chk_delivery_boy_rate_nonneg" CHECK ("rate_per_litre_minor" >= 0),
  ADD CONSTRAINT "chk_delivery_boy_bps_range" CHECK ("commission_bps" >= 0 AND "commission_bps" <= 10000);

-- Create operational_rules singleton table (7:00 PM IST cutoff)
CREATE TABLE "operational_rules" (
  "id" TEXT NOT NULL DEFAULT 'default',
  "cutoff_hour_ist" INTEGER NOT NULL DEFAULT 19,
  "cutoff_minute_ist" INTEGER NOT NULL DEFAULT 0,
  "cutoff_enabled" BOOLEAN NOT NULL DEFAULT true,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "operational_rules_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "chk_cutoff_hour_ist" CHECK ("cutoff_hour_ist" >= 0 AND "cutoff_hour_ist" <= 23),
  CONSTRAINT "chk_cutoff_minute_ist" CHECK ("cutoff_minute_ist" >= 0 AND "cutoff_minute_ist" <= 59)
);

-- Create vendor_profiles
CREATE TABLE "vendor_profiles" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "company_name" TEXT NOT NULL,
  "contact_phone" TEXT NOT NULL,
  "rate_per_litre_minor" INTEGER NOT NULL DEFAULT 5500,
  "notes" TEXT,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  CONSTRAINT "vendor_profiles_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "chk_vendor_rate_nonneg" CHECK ("rate_per_litre_minor" >= 0)
);
CREATE UNIQUE INDEX "vendor_profiles_user_id_key" ON "vendor_profiles"("user_id");
CREATE INDEX "vendor_profiles_is_active_deleted_at_idx" ON "vendor_profiles"("is_active", "deleted_at");
ALTER TABLE "vendor_profiles"
  ADD CONSTRAINT "vendor_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Create vendor_daily_batches
CREATE TABLE "vendor_daily_batches" (
  "id" TEXT NOT NULL,
  "vendor_id" TEXT NOT NULL,
  "supply_date" DATE NOT NULL,
  "total_imported_pouches" INTEGER NOT NULL,
  "total_imported_volume_ml" INTEGER NOT NULL,
  "notes" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "vendor_daily_batches_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "chk_vendor_batch_pouches_nonneg" CHECK ("total_imported_pouches" >= 0),
  CONSTRAINT "chk_vendor_batch_volume_nonneg" CHECK ("total_imported_volume_ml" >= 0)
);
CREATE UNIQUE INDEX "vendor_daily_batches_vendor_id_supply_date_key" ON "vendor_daily_batches"("vendor_id", "supply_date");
CREATE INDEX "vendor_daily_batches_supply_date_idx" ON "vendor_daily_batches"("supply_date" DESC);
ALTER TABLE "vendor_daily_batches"
  ADD CONSTRAINT "vendor_daily_batches_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendor_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Create vendor_boy_allocations
CREATE TABLE "vendor_boy_allocations" (
  "id" TEXT NOT NULL,
  "batch_id" TEXT NOT NULL,
  "delivery_boy_id" TEXT NOT NULL,
  "supply_date" DATE NOT NULL,
  "allocated_pouches" INTEGER NOT NULL,
  "returned_pouches" INTEGER NOT NULL DEFAULT 0,
  "notes" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "vendor_boy_allocations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "chk_allocation_pouches_nonneg" CHECK ("allocated_pouches" >= 0),
  CONSTRAINT "chk_returned_pouches_nonneg" CHECK ("returned_pouches" >= 0)
);
CREATE UNIQUE INDEX "vendor_boy_allocations_batch_id_delivery_boy_id_key" ON "vendor_boy_allocations"("batch_id", "delivery_boy_id");
CREATE INDEX "vendor_boy_allocations_delivery_boy_id_supply_date_idx" ON "vendor_boy_allocations"("delivery_boy_id", "supply_date");
CREATE INDEX "vendor_boy_allocations_supply_date_idx" ON "vendor_boy_allocations"("supply_date");
ALTER TABLE "vendor_boy_allocations"
  ADD CONSTRAINT "vendor_boy_allocations_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "vendor_daily_batches"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "vendor_boy_allocations_delivery_boy_id_fkey" FOREIGN KEY ("delivery_boy_id") REFERENCES "delivery_boy_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Create leakage_claims
CREATE TABLE "leakage_claims" (
  "id" TEXT NOT NULL,
  "allocation_id" TEXT NOT NULL,
  "delivery_boy_id" TEXT NOT NULL,
  "supply_date" DATE NOT NULL,
  "wasted_pouches" INTEGER NOT NULL,
  "photo_storage_key" TEXT NOT NULL,
  "photo_mime_type" TEXT NOT NULL,
  "photo_size_bytes" INTEGER NOT NULL,
  "captured_at" TIMESTAMPTZ(6) NOT NULL,
  "capture_latitude" DOUBLE PRECISION,
  "capture_longitude" DOUBLE PRECISION,
  "notes" TEXT,
  "status" "LeakageClaimStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
  "reviewed_by_user_id" TEXT,
  "reviewed_at" TIMESTAMPTZ(6),
  "review_note" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "leakage_claims_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "chk_leakage_wasted_positive" CHECK ("wasted_pouches" > 0)
);
CREATE INDEX "leakage_claims_allocation_id_status_idx" ON "leakage_claims"("allocation_id", "status");
CREATE INDEX "leakage_claims_delivery_boy_id_supply_date_idx" ON "leakage_claims"("delivery_boy_id", "supply_date");
CREATE INDEX "leakage_claims_status_created_at_idx" ON "leakage_claims"("status", "created_at" DESC);
ALTER TABLE "leakage_claims"
  ADD CONSTRAINT "leakage_claims_allocation_id_fkey" FOREIGN KEY ("allocation_id") REFERENCES "vendor_boy_allocations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "leakage_claims_delivery_boy_id_fkey" FOREIGN KEY ("delivery_boy_id") REFERENCES "delivery_boy_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "leakage_claims_reviewed_by_user_id_fkey" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Create customer_society_groups
CREATE TABLE "customer_society_groups" (
  "id" TEXT NOT NULL,
  "delivery_boy_id" TEXT NOT NULL,
  "zone_id" TEXT,
  "name" TEXT NOT NULL,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "customer_society_groups_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "customer_society_groups_delivery_boy_id_sort_order_idx" ON "customer_society_groups"("delivery_boy_id", "sort_order");
ALTER TABLE "customer_society_groups"
  ADD CONSTRAINT "customer_society_groups_delivery_boy_id_fkey" FOREIGN KEY ("delivery_boy_id") REFERENCES "delivery_boy_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "customer_society_groups_zone_id_fkey" FOREIGN KEY ("zone_id") REFERENCES "delivery_zones"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Alter customer_profiles: society group + route sequence
ALTER TABLE "customer_profiles"
  ADD COLUMN "society_group_id" TEXT,
  ADD COLUMN "route_sequence_order" INTEGER NOT NULL DEFAULT 0;
CREATE INDEX "customer_profiles_assigned_delivery_boy_id_society_group_id_route_sequence_order_idx"
  ON "customer_profiles"("assigned_delivery_boy_id", "society_group_id", "route_sequence_order");
ALTER TABLE "customer_profiles"
  ADD CONSTRAINT "customer_profiles_society_group_id_fkey" FOREIGN KEY ("society_group_id") REFERENCES "customer_society_groups"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Alter daily_delivery_records: actual delivered by boy (for leave substitution salary crediting)
ALTER TABLE "daily_delivery_records"
  ADD COLUMN "actual_delivered_by_boy_id" TEXT;
CREATE INDEX "daily_delivery_records_actual_delivered_by_boy_id_delivery_date_status_idx"
  ON "daily_delivery_records"("actual_delivered_by_boy_id", "delivery_date", "status");
ALTER TABLE "daily_delivery_records"
  ADD CONSTRAINT "daily_delivery_records_actual_delivered_by_boy_id_fkey" FOREIGN KEY ("actual_delivered_by_boy_id") REFERENCES "delivery_boy_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Create delivery_boy_leave_substitutions
CREATE TABLE "delivery_boy_leave_substitutions" (
  "id" TEXT NOT NULL,
  "absent_delivery_boy_id" TEXT NOT NULL,
  "substitute_delivery_boy_id" TEXT NOT NULL,
  "zone_id" TEXT,
  "start_date" DATE NOT NULL,
  "end_date" DATE NOT NULL,
  "reason" TEXT,
  "assigned_by_user_id" TEXT,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "delivery_boy_leave_substitutions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "chk_substitution_dates" CHECK ("start_date" <= "end_date"),
  CONSTRAINT "chk_substitution_diff_boys" CHECK ("absent_delivery_boy_id" <> "substitute_delivery_boy_id")
);
CREATE INDEX "delivery_boy_leave_substitutions_absent_delivery_boy_id_is_active_start_date_end_date_idx"
  ON "delivery_boy_leave_substitutions"("absent_delivery_boy_id", "is_active", "start_date", "end_date");
CREATE INDEX "delivery_boy_leave_substitutions_substitute_delivery_boy_id_is_active_start_date_end_date_idx"
  ON "delivery_boy_leave_substitutions"("substitute_delivery_boy_id", "is_active", "start_date", "end_date");
ALTER TABLE "delivery_boy_leave_substitutions"
  ADD CONSTRAINT "delivery_boy_leave_substitutions_absent_delivery_boy_id_fkey" FOREIGN KEY ("absent_delivery_boy_id") REFERENCES "delivery_boy_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "delivery_boy_leave_substitutions_substitute_delivery_boy_id_fkey" FOREIGN KEY ("substitute_delivery_boy_id") REFERENCES "delivery_boy_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "delivery_boy_leave_substitutions_zone_id_fkey" FOREIGN KEY ("zone_id") REFERENCES "delivery_zones"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "delivery_boy_leave_substitutions_assigned_by_user_id_fkey" FOREIGN KEY ("assigned_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Create delivery_salary_statements
CREATE TABLE "delivery_salary_statements" (
  "id" TEXT NOT NULL,
  "delivery_boy_id" TEXT NOT NULL,
  "period_month" TEXT NOT NULL,
  "salary_mode" "SalaryMode" NOT NULL,
  "rate_per_litre_minor" INTEGER NOT NULL,
  "commission_bps" INTEGER NOT NULL,
  "own_volume_ml" INTEGER NOT NULL,
  "substitute_volume_ml" INTEGER NOT NULL,
  "total_volume_ml" INTEGER NOT NULL,
  "delivered_value_minor" INTEGER NOT NULL,
  "gross_salary_minor" INTEGER NOT NULL,
  "status" "SalaryStatementStatus" NOT NULL DEFAULT 'DRAFT',
  "approved_by_user_id" TEXT,
  "paid_at" TIMESTAMPTZ(6),
  "idempotency_key" TEXT,
  "notes" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "delivery_salary_statements_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "chk_salary_gross_nonneg" CHECK ("gross_salary_minor" >= 0)
);
CREATE UNIQUE INDEX "delivery_salary_statements_delivery_boy_id_period_month_key" ON "delivery_salary_statements"("delivery_boy_id", "period_month");
CREATE UNIQUE INDEX "delivery_salary_statements_idempotency_key_key" ON "delivery_salary_statements"("idempotency_key");
CREATE INDEX "delivery_salary_statements_period_month_status_idx" ON "delivery_salary_statements"("period_month", "status");
ALTER TABLE "delivery_salary_statements"
  ADD CONSTRAINT "delivery_salary_statements_delivery_boy_id_fkey" FOREIGN KEY ("delivery_boy_id") REFERENCES "delivery_boy_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "delivery_salary_statements_approved_by_user_id_fkey" FOREIGN KEY ("approved_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Create cod_cash_handovers (before cod_cash_collections for FK)
CREATE TABLE "cod_cash_handovers" (
  "id" TEXT NOT NULL,
  "delivery_boy_id" TEXT NOT NULL,
  "amount_minor" INTEGER NOT NULL,
  "confirmed_by_user_id" TEXT NOT NULL,
  "confirmed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "notes" TEXT,
  "idempotency_key" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "cod_cash_handovers_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "chk_cod_handover_positive" CHECK ("amount_minor" > 0)
);
CREATE UNIQUE INDEX "cod_cash_handovers_idempotency_key_key" ON "cod_cash_handovers"("idempotency_key");
CREATE INDEX "cod_cash_handovers_delivery_boy_id_confirmed_at_idx" ON "cod_cash_handovers"("delivery_boy_id", "confirmed_at" DESC);
ALTER TABLE "cod_cash_handovers"
  ADD CONSTRAINT "cod_cash_handovers_delivery_boy_id_fkey" FOREIGN KEY ("delivery_boy_id") REFERENCES "delivery_boy_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "cod_cash_handovers_confirmed_by_user_id_fkey" FOREIGN KEY ("confirmed_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Create cod_cash_collections
CREATE TABLE "cod_cash_collections" (
  "id" TEXT NOT NULL,
  "delivery_boy_id" TEXT NOT NULL,
  "customer_id" TEXT NOT NULL,
  "source_type" "CodSourceType" NOT NULL,
  "source_id" TEXT,
  "collection_date" DATE NOT NULL,
  "amount_minor" INTEGER NOT NULL,
  "notes" TEXT,
  "collected_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "handover_id" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "cod_cash_collections_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "chk_cod_collection_positive" CHECK ("amount_minor" > 0)
);
CREATE INDEX "cod_cash_collections_delivery_boy_id_handover_id_idx" ON "cod_cash_collections"("delivery_boy_id", "handover_id");
CREATE INDEX "cod_cash_collections_customer_id_collection_date_idx" ON "cod_cash_collections"("customer_id", "collection_date");
ALTER TABLE "cod_cash_collections"
  ADD CONSTRAINT "cod_cash_collections_delivery_boy_id_fkey" FOREIGN KEY ("delivery_boy_id") REFERENCES "delivery_boy_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "cod_cash_collections_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customer_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "cod_cash_collections_handover_id_fkey" FOREIGN KEY ("handover_id") REFERENCES "cod_cash_handovers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
