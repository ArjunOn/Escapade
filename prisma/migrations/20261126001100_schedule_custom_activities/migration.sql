ALTER TABLE "PlannerSlot"
  ADD COLUMN "customActivityId" TEXT,
  ADD CONSTRAINT "PlannerSlot_customActivityId_fkey"
    FOREIGN KEY ("customActivityId") REFERENCES "Activity"("id") ON DELETE SET NULL ON UPDATE CASCADE;
