-- AlterTable
ALTER TABLE "locations" ADD COLUMN     "buildingUse" INTEGER,
ADD COLUMN     "federalDistrict" TEXT,
ADD COLUMN     "postalCode" TEXT,
ADD COLUMN     "province" TEXT;
