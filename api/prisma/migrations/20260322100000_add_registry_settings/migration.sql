-- AlterTable
ALTER TABLE "site_settings" ADD COLUMN     "gitea_registry_url" TEXT NOT NULL DEFAULT 'gitea.bnkops.com/admin',
ADD COLUMN     "use_registry_for_upgrade" BOOLEAN NOT NULL DEFAULT false;
