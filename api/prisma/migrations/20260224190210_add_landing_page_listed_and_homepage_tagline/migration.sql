-- AlterTable
ALTER TABLE "landing_pages" ADD COLUMN     "listed" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "site_settings" ADD COLUMN     "homepage_tagline" TEXT;
