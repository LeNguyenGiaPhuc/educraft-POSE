-- Add immutable deadline versions so superseded background jobs become no-ops.
ALTER TABLE "activities"
ADD COLUMN "deadline_version" INTEGER NOT NULL DEFAULT 0;

UPDATE "activities"
SET "deadline_version" = 1
WHERE "closes_at" IS NOT NULL;

ALTER TABLE "notebook_check_periods"
ADD COLUMN "deadline_version" INTEGER NOT NULL DEFAULT 1;

ALTER TABLE "activities"
ADD CONSTRAINT "activities_deadline_version_check" CHECK ("deadline_version" >= 0);

ALTER TABLE "notebook_check_periods"
ADD CONSTRAINT "notebook_check_periods_deadline_version_check" CHECK ("deadline_version" > 0);
