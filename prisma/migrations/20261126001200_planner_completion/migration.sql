ALTER TABLE "PlannerSlot"
  ADD COLUMN "completedAt" TIMESTAMPTZ(3),
  ADD COLUMN reflection TEXT,
  ADD CONSTRAINT "PlannerSlot_completion_consistency" CHECK (
    ("completedAt" IS NULL OR "cancelledAt" IS NULL) AND
    (reflection IS NULL OR "completedAt" IS NOT NULL)
  );
