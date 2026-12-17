ALTER TABLE "schedule_events"
  ADD COLUMN "source_key" VARCHAR(120);

CREATE UNIQUE INDEX "schedule_events_source_key_key"
  ON "schedule_events"("source_key");
