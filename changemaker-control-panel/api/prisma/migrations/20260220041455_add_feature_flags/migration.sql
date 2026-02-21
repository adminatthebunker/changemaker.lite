-- AlterTable
ALTER TABLE "instances" ADD COLUMN     "enable_dev_tools" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "enable_payments" BOOLEAN NOT NULL DEFAULT false;
