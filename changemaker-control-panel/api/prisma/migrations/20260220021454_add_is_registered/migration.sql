-- AlterTable
ALTER TABLE "instances" ADD COLUMN     "is_registered" BOOLEAN NOT NULL DEFAULT false,
ALTER COLUMN "encrypted_secrets" DROP NOT NULL;
