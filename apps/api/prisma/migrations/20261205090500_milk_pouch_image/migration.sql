-- Additive migration: Add optional image_url column to milk_pouches
ALTER TABLE "milk_pouches"
  ADD COLUMN IF NOT EXISTS "image_url" TEXT;
