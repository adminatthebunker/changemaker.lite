-- AlterTable
ALTER TABLE "site_settings" ADD COLUMN     "sms_shift_reminder_hours" INTEGER NOT NULL DEFAULT 24,
ADD COLUMN     "sms_shift_reminders" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "sms_shift_signup_confirm" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "sms_volunteer_welcome" BOOLEAN NOT NULL DEFAULT false;
