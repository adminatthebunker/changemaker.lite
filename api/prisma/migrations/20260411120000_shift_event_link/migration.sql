
-- AlterTable
ALTER TABLE "shifts" ADD COLUMN     "ticketed_event_id" TEXT;

-- AddForeignKey
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_ticketed_event_id_fkey" FOREIGN KEY ("ticketed_event_id") REFERENCES "ticketed_events"("id") ON DELETE SET NULL ON UPDATE CASCADE;

