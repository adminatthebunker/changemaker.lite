-- CreateEnum
CREATE TYPE "MkdocsExportMode" AS ENUM ('THEMED', 'STANDALONE');

-- AlterTable
ALTER TABLE "landing_pages" ADD COLUMN     "mkdocsExportMode" "MkdocsExportMode" NOT NULL DEFAULT 'THEMED',
ADD COLUMN     "mkdocsHideNav" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "mkdocsHideToc" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "mkdocsStubPath" TEXT;
