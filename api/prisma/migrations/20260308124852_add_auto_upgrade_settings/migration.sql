-- AlterTable
ALTER TABLE "site_settings" ADD COLUMN     "auto_upgrade_pull_services" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "auto_upgrade_schedule" TEXT NOT NULL DEFAULT 'daily-3am',
ADD COLUMN     "enable_auto_upgrade" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "notify_admin_auto_upgrade" BOOLEAN NOT NULL DEFAULT true;
