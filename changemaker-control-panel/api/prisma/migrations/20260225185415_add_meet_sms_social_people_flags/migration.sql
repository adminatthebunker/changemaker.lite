-- AlterTable
ALTER TABLE "instances" ADD COLUMN     "enable_meet" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "enable_people" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "enable_sms" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "enable_social" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "jvb_advertise_ip" TEXT;
