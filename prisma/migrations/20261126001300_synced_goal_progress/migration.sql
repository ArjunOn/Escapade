ALTER TABLE "Goal" ADD COLUMN "syncedCompletion" BOOLEAN NOT NULL DEFAULT FALSE;
CREATE INDEX "PlannerSlot_userId_completedAt_idx" ON "PlannerSlot"("userId", "completedAt");
