-- Additive migration: Add personal details (blood group, emergency contact, address)
-- and private Aadhaar / PAN document fields to delivery_boy_profiles.
ALTER TABLE "delivery_boy_profiles"
  ADD COLUMN IF NOT EXISTS "blood_group" TEXT,
  ADD COLUMN IF NOT EXISTS "emergency_contact_name" TEXT,
  ADD COLUMN IF NOT EXISTS "emergency_contact_phone" TEXT,
  ADD COLUMN IF NOT EXISTS "address" TEXT,
  ADD COLUMN IF NOT EXISTS "aadhaar_number" TEXT,
  ADD COLUMN IF NOT EXISTS "pan_number" TEXT,
  ADD COLUMN IF NOT EXISTS "aadhaar_image_key" TEXT,
  ADD COLUMN IF NOT EXISTS "aadhaar_image_mime" TEXT,
  ADD COLUMN IF NOT EXISTS "pan_image_key" TEXT,
  ADD COLUMN IF NOT EXISTS "pan_image_mime" TEXT;
