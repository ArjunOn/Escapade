ALTER TABLE "BudgetExpense" ADD COLUMN "operationId" TEXT, ADD COLUMN "description" TEXT;
CREATE UNIQUE INDEX "BudgetExpense_periodId_operationId_key" ON "BudgetExpense"("periodId", "operationId");
