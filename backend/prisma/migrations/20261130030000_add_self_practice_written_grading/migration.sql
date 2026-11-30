ALTER TYPE "automation_job_type" ADD VALUE 'SELF_PRACTICE_WRITTEN_GRADING';

ALTER TABLE "self_practice_sessions"
  ADD COLUMN "grading_attempt_id" UUID,
  ADD COLUMN "grading_requested_at" TIMESTAMPTZ(6),
  ADD COLUMN "grading_started_at" TIMESTAMPTZ(6),
  ADD COLUMN "grading_completed_at" TIMESTAMPTZ(6),
  ADD COLUMN "last_grading_error_code" VARCHAR(120);
