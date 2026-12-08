-- CreateEnum
CREATE TYPE "PartnerCashEntryType" AS ENUM ('ADVANCE', 'CHANGE_FLOAT', 'EXPENSE_ALLOWANCE', 'BONUS_HANDOUT', 'REPAYMENT', 'SALARY_DEDUCTION');

-- CreateEnum
CREATE TYPE "PartnerCashPaymentMode" AS ENUM ('CASH', 'UPI', 'BANK_TRANSFER', 'SALARY_DEDUCTION');

-- CreateTable
CREATE TABLE "delivery_partner_cash_entries" (
    "id" TEXT NOT NULL,
    "delivery_boy_id" TEXT NOT NULL,
    "entry_type" "PartnerCashEntryType" NOT NULL,
    "payment_mode" "PartnerCashPaymentMode" NOT NULL DEFAULT 'CASH',
    "amount_minor" INTEGER NOT NULL,
    "is_recoverable" BOOLEAN NOT NULL DEFAULT true,
    "entry_date" DATE NOT NULL,
    "reference_no" TEXT,
    "notes" TEXT NOT NULL,
    "recorded_by_user_id" TEXT NOT NULL,
    "salary_statement_id" TEXT,
    "voided_at" TIMESTAMPTZ(6),
    "voided_by_user_id" TEXT,
    "void_reason" TEXT,
    "idempotency_key" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "delivery_partner_cash_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "delivery_partner_cash_entries_idempotency_key_key" ON "delivery_partner_cash_entries"("idempotency_key");

-- CreateIndex
CREATE INDEX "delivery_partner_cash_entries_delivery_boy_id_voided_at_ent_idx" ON "delivery_partner_cash_entries"("delivery_boy_id", "voided_at", "entry_date" DESC);

-- CreateIndex
CREATE INDEX "delivery_partner_cash_entries_entry_date_idx" ON "delivery_partner_cash_entries"("entry_date" DESC);

-- CreateIndex
CREATE INDEX "delivery_partner_cash_entries_salary_statement_id_idx" ON "delivery_partner_cash_entries"("salary_statement_id");

-- AddForeignKey
ALTER TABLE "delivery_partner_cash_entries" ADD CONSTRAINT "delivery_partner_cash_entries_delivery_boy_id_fkey" FOREIGN KEY ("delivery_boy_id") REFERENCES "delivery_boy_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_partner_cash_entries" ADD CONSTRAINT "delivery_partner_cash_entries_recorded_by_user_id_fkey" FOREIGN KEY ("recorded_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_partner_cash_entries" ADD CONSTRAINT "delivery_partner_cash_entries_voided_by_user_id_fkey" FOREIGN KEY ("voided_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_partner_cash_entries" ADD CONSTRAINT "delivery_partner_cash_entries_salary_statement_id_fkey" FOREIGN KEY ("salary_statement_id") REFERENCES "delivery_salary_statements"("id") ON DELETE SET NULL ON UPDATE CASCADE;
