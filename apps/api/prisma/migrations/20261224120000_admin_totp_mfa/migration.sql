-- Additive migration: Optional TOTP 2FA (MFA) for SUPER_ADMIN & FINANCE accounts
ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "totp_secret_enc" TEXT,
  ADD COLUMN IF NOT EXISTS "totp_enabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "totp_enabled_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "totp_backup_code_hashes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
