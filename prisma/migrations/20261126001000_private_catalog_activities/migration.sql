ALTER TABLE "Activity" ADD COLUMN "operationId" TEXT, ADD COLUMN "costMinor" BIGINT;

ALTER TABLE "Activity" ADD CONSTRAINT "Activity_custom_cost"
  CHECK ("operationId" IS NULL OR ("costMinor" IS NOT NULL AND "costMinor" >= 0));

CREATE UNIQUE INDEX "Activity_userId_operationId_key" ON "Activity"("userId", "operationId");
CREATE INDEX "Activity_userId_id_idx" ON "Activity"("userId", "id");
