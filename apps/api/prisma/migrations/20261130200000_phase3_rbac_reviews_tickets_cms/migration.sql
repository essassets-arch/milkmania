-- Phase 3: Deep Sub-User RBAC, Photo/Video Reviews, Support Tickets & Policy CMS (Additive Migration)

CREATE TYPE "TicketStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED');
CREATE TYPE "TicketPriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH');
CREATE TYPE "ReviewMediaType" AS ENUM ('NONE', 'PHOTO', 'VIDEO');

CREATE TABLE "staff_roles" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "permissions" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "staff_roles_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "staff_roles_name_key" ON "staff_roles"("name");

ALTER TABLE "users" ADD COLUMN "staff_role_id" TEXT;
ALTER TABLE "users"
  ADD CONSTRAINT "users_staff_role_id_fkey"
    FOREIGN KEY ("staff_role_id") REFERENCES "staff_roles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "customer_reviews" (
  "id" TEXT NOT NULL,
  "customer_id" TEXT NOT NULL,
  "addon_order_id" TEXT,
  "addon_product_id" TEXT,
  "rating" INTEGER NOT NULL CHECK ("rating" >= 1 AND "rating" <= 5),
  "comment" TEXT,
  "media_file_key" TEXT,
  "media_mime_type" TEXT,
  "media_type" "ReviewMediaType" NOT NULL DEFAULT 'NONE',
  "is_approved" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "customer_reviews_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "customer_reviews_is_approved_created_at_idx" ON "customer_reviews"("is_approved", "created_at" DESC);
CREATE INDEX "customer_reviews_customer_id_created_at_idx" ON "customer_reviews"("customer_id", "created_at" DESC);
ALTER TABLE "customer_reviews"
  ADD CONSTRAINT "customer_reviews_customer_id_fkey"
    FOREIGN KEY ("customer_id") REFERENCES "customer_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "support_tickets" (
  "id" TEXT NOT NULL,
  "ticket_number" TEXT NOT NULL,
  "customer_id" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "category" TEXT NOT NULL DEFAULT 'GENERAL',
  "description" TEXT NOT NULL,
  "priority" "TicketPriority" NOT NULL DEFAULT 'MEDIUM',
  "status" "TicketStatus" NOT NULL DEFAULT 'OPEN',
  "assigned_to_user_id" TEXT,
  "resolution_note" TEXT,
  "resolved_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "support_tickets_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "support_tickets_ticket_number_key" ON "support_tickets"("ticket_number");
CREATE INDEX "support_tickets_status_created_at_idx" ON "support_tickets"("status", "created_at" DESC);
CREATE INDEX "support_tickets_customer_id_created_at_idx" ON "support_tickets"("customer_id", "created_at" DESC);
ALTER TABLE "support_tickets"
  ADD CONSTRAINT "support_tickets_customer_id_fkey"
    FOREIGN KEY ("customer_id") REFERENCES "customer_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "support_tickets_assigned_to_user_id_fkey"
    FOREIGN KEY ("assigned_to_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "support_ticket_messages" (
  "id" TEXT NOT NULL,
  "ticket_id" TEXT NOT NULL,
  "sender_user_id" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "is_internal" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "support_ticket_messages_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "support_ticket_messages_ticket_id_created_at_idx" ON "support_ticket_messages"("ticket_id", "created_at" ASC);
ALTER TABLE "support_ticket_messages"
  ADD CONSTRAINT "support_ticket_messages_ticket_id_fkey"
    FOREIGN KEY ("ticket_id") REFERENCES "support_tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "support_ticket_messages_sender_user_id_fkey"
    FOREIGN KEY ("sender_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "policy_documents" (
  "id" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "content_markdown" TEXT NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "updated_by_user_id" TEXT,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "policy_documents_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "policy_documents_key_key" ON "policy_documents"("key");
ALTER TABLE "policy_documents"
  ADD CONSTRAINT "policy_documents_updated_by_user_id_fkey"
    FOREIGN KEY ("updated_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
