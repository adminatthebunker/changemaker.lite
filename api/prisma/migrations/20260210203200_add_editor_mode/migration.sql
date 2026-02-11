-- CreateEnum
CREATE TYPE "EditorMode" AS ENUM ('VISUAL', 'CODE');

-- AlterEnum
ALTER TYPE "CampaignEmailStatus" ADD VALUE 'QUEUED';

-- AlterTable
ALTER TABLE "landing_pages" ADD COLUMN     "editorMode" "EditorMode" NOT NULL DEFAULT 'VISUAL';
