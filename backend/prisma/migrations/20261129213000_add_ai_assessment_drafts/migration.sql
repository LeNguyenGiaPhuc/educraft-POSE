CREATE TYPE "ai_answer_suggestion_status" AS ENUM ('READY', 'MANUAL_REQUIRED');

ALTER TABLE "notebook_submissions"
  ADD COLUMN "analysis_version" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "analysis_requested_at" TIMESTAMPTZ(6),
  ADD COLUMN "analysis_started_at" TIMESTAMPTZ(6),
  ADD COLUMN "analysis_completed_at" TIMESTAMPTZ(6);

ALTER TABLE "notebook_ai_drafts"
  ADD COLUMN "analysis_version" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "exercise_submissions"
  ADD COLUMN "grading_version" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "teacher_comment" TEXT;

CREATE TABLE "exercise_ai_drafts" (
  "submission_id" UUID NOT NULL,
  "grading_version" INTEGER NOT NULL,
  "status" "processing_status" NOT NULL DEFAULT 'PENDING',
  "attempt_id" UUID,
  "requested_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "started_at" TIMESTAMPTZ(6),
  "completed_at" TIMESTAMPTZ(6),
  "generated_at" TIMESTAMPTZ(6),
  "last_error_code" VARCHAR(120),
  CONSTRAINT "exercise_ai_drafts_pkey" PRIMARY KEY ("submission_id")
);

CREATE TABLE "exercise_ai_answer_suggestions" (
  "id" UUID NOT NULL,
  "draft_submission_id" UUID NOT NULL,
  "answer_id" UUID NOT NULL,
  "status" "ai_answer_suggestion_status" NOT NULL,
  "suggested_points" DECIMAL(8,2),
  "feedback" TEXT,
  "evidence" TEXT,
  CONSTRAINT "exercise_ai_answer_suggestions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "exercise_ai_answer_citations" (
  "suggestion_id" UUID NOT NULL,
  "segment_id" UUID NOT NULL,
  "excerpt" TEXT,
  CONSTRAINT "exercise_ai_answer_citations_pkey" PRIMARY KEY ("suggestion_id", "segment_id")
);

CREATE INDEX "exercise_ai_drafts_status_requested_at_idx"
  ON "exercise_ai_drafts"("status", "requested_at");

CREATE UNIQUE INDEX "exercise_ai_answer_suggestions_draft_submission_id_answer_id_key"
  ON "exercise_ai_answer_suggestions"("draft_submission_id", "answer_id");

ALTER TABLE "exercise_ai_drafts"
  ADD CONSTRAINT "exercise_ai_drafts_submission_id_fkey"
  FOREIGN KEY ("submission_id") REFERENCES "exercise_submissions"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "exercise_ai_answer_suggestions"
  ADD CONSTRAINT "exercise_ai_answer_suggestions_draft_submission_id_fkey"
  FOREIGN KEY ("draft_submission_id") REFERENCES "exercise_ai_drafts"("submission_id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "exercise_ai_answer_suggestions"
  ADD CONSTRAINT "exercise_ai_answer_suggestions_answer_id_fkey"
  FOREIGN KEY ("answer_id") REFERENCES "student_answers"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "exercise_ai_answer_citations"
  ADD CONSTRAINT "exercise_ai_answer_citations_suggestion_id_fkey"
  FOREIGN KEY ("suggestion_id") REFERENCES "exercise_ai_answer_suggestions"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "exercise_ai_answer_citations"
  ADD CONSTRAINT "exercise_ai_answer_citations_segment_id_fkey"
  FOREIGN KEY ("segment_id") REFERENCES "material_segments"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
