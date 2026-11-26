ALTER TABLE "BudgetCommitment"
  ADD COLUMN "plannerSlotId" TEXT,
  ADD CONSTRAINT "BudgetCommitment_plannerSlotId_fkey"
    FOREIGN KEY ("plannerSlotId") REFERENCES "PlannerSlot"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

CREATE UNIQUE INDEX "BudgetCommitment_active_planner_slot"
  ON "BudgetCommitment" ("plannerSlotId") WHERE "plannerSlotId" IS NOT NULL AND "cancelledAt" IS NULL;
