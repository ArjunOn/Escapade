ALTER TABLE "BudgetExpense"
ADD COLUMN "recordedCategory" VARCHAR(60),
ADD COLUMN "categoryRevision" INTEGER NOT NULL DEFAULT 0;

UPDATE "BudgetExpense" SET "recordedCategory" = "category" WHERE "operationId" IS NOT NULL AND "category" IS NOT NULL;
