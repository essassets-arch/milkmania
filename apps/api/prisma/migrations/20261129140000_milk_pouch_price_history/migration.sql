-- CreateTable
CREATE TABLE "milk_pouch_price_history" (
    "id" TEXT NOT NULL,
    "milk_pouch_id" TEXT NOT NULL,
    "effective_from_date" DATE NOT NULL,
    "price_minor" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "milk_pouch_price_history_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "milk_pouch_price_history_milk_pouch_id_effective_from_date_idx" ON "milk_pouch_price_history"("milk_pouch_id", "effective_from_date" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "milk_pouch_price_history_milk_pouch_id_effective_from_date_key" ON "milk_pouch_price_history"("milk_pouch_id", "effective_from_date");

-- AddForeignKey
ALTER TABLE "milk_pouch_price_history" ADD CONSTRAINT "milk_pouch_price_history_milk_pouch_id_fkey" FOREIGN KEY ("milk_pouch_id") REFERENCES "milk_pouches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill baseline price history for existing pouches
INSERT INTO "milk_pouch_price_history" ("id", "milk_pouch_id", "effective_from_date", "price_minor", "created_at", "updated_at")
SELECT
    'mph_' || "id",
    "id",
    DATE '2026-01-01',
    "price_minor",
    NOW(),
    NOW()
FROM "milk_pouches"
ON CONFLICT ("milk_pouch_id", "effective_from_date") DO NOTHING;
