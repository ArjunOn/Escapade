ALTER TABLE "PlannerSlot" ADD COLUMN revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
  ADD COLUMN "lastEditId" TEXT;
