-- Add Non-Criminal Certificate KYC columns to delivery_boy_profiles

ALTER TABLE "delivery_boy_profiles"
  ADD COLUMN IF NOT EXISTS "non_criminal_cert_number" TEXT,
  ADD COLUMN IF NOT EXISTS "non_criminal_cert_image_key" TEXT,
  ADD COLUMN IF NOT EXISTS "non_criminal_cert_image_mime" TEXT;
