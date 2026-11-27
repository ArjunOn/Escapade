CREATE TABLE "GroupExpenseAllocation" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "sourceExpenseId" TEXT NOT NULL,
    "participantCount" INTEGER NOT NULL CHECK ("participantCount" BETWEEN 2 AND 100),
    CONSTRAINT "GroupExpenseAllocation_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "GroupExpenseAllocation_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "PlanningGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "GroupExpenseAllocation_sourceExpenseId_fkey" FOREIGN KEY ("sourceExpenseId") REFERENCES "BudgetExpense"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "GroupExpenseShare" (
    "allocationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "amountMinor" BIGINT NOT NULL CHECK ("amountMinor" >= 0),
    CONSTRAINT "GroupExpenseShare_pkey" PRIMARY KEY ("allocationId", "userId"),
    CONSTRAINT "GroupExpenseShare_allocationId_fkey" FOREIGN KEY ("allocationId") REFERENCES "GroupExpenseAllocation"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "GroupExpenseShare_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "GroupExpenseAllocation_groupId_sourceExpenseId_key" ON "GroupExpenseAllocation"("groupId", "sourceExpenseId");
CREATE INDEX "GroupExpenseAllocation_sourceExpenseId_idx" ON "GroupExpenseAllocation"("sourceExpenseId");
CREATE INDEX "GroupExpenseShare_userId_idx" ON "GroupExpenseShare"("userId");
ALTER TABLE "GroupExpenseAllocation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "GroupExpenseShare" ENABLE ROW LEVEL SECURITY;
