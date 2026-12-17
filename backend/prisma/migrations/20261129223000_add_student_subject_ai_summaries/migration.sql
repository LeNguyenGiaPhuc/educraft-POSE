CREATE TYPE "student_ai_summary_status" AS ENUM ('PENDING', 'PROCESSING', 'READY', 'FAILED');

CREATE TABLE "student_subject_ai_summaries" (
  "id" UUID NOT NULL,
  "student_id" UUID NOT NULL,
  "classroom_subject_id" UUID NOT NULL,
  "status" "student_ai_summary_status" NOT NULL DEFAULT 'PENDING',
  "summary" TEXT,
  "topics" JSONB NOT NULL DEFAULT '[]',
  "learning_signals" JSONB NOT NULL DEFAULT '[]',
  "prompt_count" INTEGER NOT NULL DEFAULT 0,
  "requested_version" INTEGER NOT NULL DEFAULT 0,
  "processed_version" INTEGER NOT NULL DEFAULT 0,
  "last_processed_message_at" TIMESTAMPTZ(6),
  "last_processed_message_id" UUID,
  "requested_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "generated_at" TIMESTAMPTZ(6),
  "last_error_code" VARCHAR(120),
  CONSTRAINT "student_subject_ai_summaries_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "student_subject_ai_summaries_student_id_classroom_subject_id_key"
  ON "student_subject_ai_summaries"("student_id", "classroom_subject_id");
CREATE INDEX "student_subject_ai_summaries_status_requested_at_idx"
  ON "student_subject_ai_summaries"("status", "requested_at");

ALTER TABLE "student_subject_ai_summaries"
  ADD CONSTRAINT "student_subject_ai_summaries_student_id_fkey"
  FOREIGN KEY ("student_id") REFERENCES "users"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "student_subject_ai_summaries"
  ADD CONSTRAINT "student_subject_ai_summaries_classroom_subject_id_fkey"
  FOREIGN KEY ("classroom_subject_id") REFERENCES "classroom_subjects"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
