-- AlterTable: Add reserved_count for ticket overselling prevention
-- Tracks pending Stripe checkout sessions to prevent concurrent overselling
ALTER TABLE "ticket_tiers" ADD COLUMN "reserved_count" INTEGER NOT NULL DEFAULT 0;
