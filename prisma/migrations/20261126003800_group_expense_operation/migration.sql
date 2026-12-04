CREATE TABLE "GroupExpenseOperation" (
    "groupId" TEXT NOT NULL,
    "sourceExpenseId" TEXT NOT NULL,
    "operationId" TEXT NOT NULL,
    "allocationId" TEXT NOT NULL,
    CONSTRAINT "GroupExpenseOperation_pkey" PRIMARY KEY ("groupId", "sourceExpenseId", "operationId"),
    CONSTRAINT "GroupExpenseOperation_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "PlanningGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "GroupExpenseOperation_sourceExpenseId_fkey" FOREIGN KEY ("sourceExpenseId") REFERENCES "BudgetExpense"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "GroupExpenseOperation_sourceExpenseId_idx" ON "GroupExpenseOperation"("sourceExpenseId");
ALTER TABLE "GroupExpenseOperation" ENABLE ROW LEVEL SECURITY;
