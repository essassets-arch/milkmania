-- Multi-Panel Authority & Access Control (Panel Defaults + Per-Person Overrides)

DO $$ BEGIN
  CREATE TYPE "AuthorityPanel" AS ENUM ('ADMIN_STAFF', 'FINANCE', 'VENDOR', 'DELIVERY', 'CUSTOMER');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "panel_authority_policies" (
  "id" TEXT NOT NULL,
  "panel" "AuthorityPanel" NOT NULL,
  "section_key" TEXT NOT NULL,
  "can_read" BOOLEAN NOT NULL DEFAULT true,
  "can_write" BOOLEAN NOT NULL DEFAULT true,
  "can_edit" BOOLEAN NOT NULL DEFAULT true,
  "can_delete" BOOLEAN NOT NULL DEFAULT true,
  "updated_by_user_id" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "panel_authority_policies_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "chk_panel_authority_read_dependency"
    CHECK ("can_read" = TRUE OR ("can_write" = FALSE AND "can_edit" = FALSE AND "can_delete" = FALSE))
);

CREATE TABLE IF NOT EXISTS "user_authority_overrides" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "panel" "AuthorityPanel" NOT NULL,
  "section_key" TEXT NOT NULL,
  "can_read" BOOLEAN NOT NULL,
  "can_write" BOOLEAN NOT NULL,
  "can_edit" BOOLEAN NOT NULL,
  "can_delete" BOOLEAN NOT NULL,
  "updated_by_user_id" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "user_authority_overrides_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "chk_user_authority_read_dependency"
    CHECK ("can_read" = TRUE OR ("can_write" = FALSE AND "can_edit" = FALSE AND "can_delete" = FALSE))
);

CREATE UNIQUE INDEX IF NOT EXISTS "panel_authority_policies_panel_section_key_key"
  ON "panel_authority_policies"("panel", "section_key");

CREATE INDEX IF NOT EXISTS "panel_authority_policies_panel_idx"
  ON "panel_authority_policies"("panel");

CREATE UNIQUE INDEX IF NOT EXISTS "user_authority_overrides_user_id_panel_section_key_key"
  ON "user_authority_overrides"("user_id", "panel", "section_key");

CREATE INDEX IF NOT EXISTS "user_authority_overrides_user_id_panel_idx"
  ON "user_authority_overrides"("user_id", "panel");

CREATE INDEX IF NOT EXISTS "user_authority_overrides_panel_section_key_idx"
  ON "user_authority_overrides"("panel", "section_key");

DO $$ BEGIN
  ALTER TABLE "panel_authority_policies"
    ADD CONSTRAINT "panel_authority_policies_updated_by_user_id_fkey"
    FOREIGN KEY ("updated_by_user_id") REFERENCES "users"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "user_authority_overrides"
    ADD CONSTRAINT "user_authority_overrides_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "user_authority_overrides"
    ADD CONSTRAINT "user_authority_overrides_updated_by_user_id_fkey"
    FOREIGN KEY ("updated_by_user_id") REFERENCES "users"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
