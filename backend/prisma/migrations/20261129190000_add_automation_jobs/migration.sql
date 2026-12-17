-- CreateEnum
CREATE TYPE "automation_job_type" AS ENUM (
  'MATERIAL_PROCESSING',
  'NOTEBOOK_ANALYSIS',
  'WRITTEN_GRADING',
  'ACTIVITY_AUTO_CLOSE',
  'NOTEBOOK_PERIOD_AUTO_CLOSE',
  'DEADLINE_REMINDER',
  'STUDENT_AI_SUMMARY',
  'DEPLOYMENT_RECONCILIATION'
);

-- CreateEnum
CREATE TYPE "automation_job_status" AS ENUM (
  'PENDING',
  'PROCESSING',
  'SUCCEEDED',
  'FAILED',
  'CANCELLED'
);

-- CreateTable
CREATE TABLE "automation_jobs" (
  "id" UUID NOT NULL,
  "job_type" "automation_job_type" NOT NULL,
  "dedupe_key" VARCHAR(250) NOT NULL,
  "payload" JSONB NOT NULL,
  "status" "automation_job_status" NOT NULL DEFAULT 'PENDING',
  "priority" SMALLINT NOT NULL DEFAULT 0,
  "attempt_count" SMALLINT NOT NULL DEFAULT 0,
  "max_attempts" SMALLINT NOT NULL DEFAULT 3,
  "available_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "locked_at" TIMESTAMPTZ(6),
  "lease_expires_at" TIMESTAMPTZ(6),
  "worker_token" UUID,
  "last_error_code" VARCHAR(120),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completed_at" TIMESTAMPTZ(6),

  CONSTRAINT "automation_jobs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "automation_jobs_attempt_count_check" CHECK ("attempt_count" >= 0),
  CONSTRAINT "automation_jobs_max_attempts_check" CHECK ("max_attempts" > 0)
);

-- CreateIndex
CREATE UNIQUE INDEX "automation_jobs_dedupe_key_key" ON "automation_jobs"("dedupe_key");

-- CreateIndex
CREATE INDEX "automation_jobs_status_available_at_priority_idx"
ON "automation_jobs"("status", "available_at", "priority");

-- CreateIndex
CREATE INDEX "automation_jobs_lease_expires_at_idx"
ON "automation_jobs"("lease_expires_at");
