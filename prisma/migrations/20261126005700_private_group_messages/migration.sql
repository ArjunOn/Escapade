CREATE TABLE "PlanningGroupMessage" (
  "id" TEXT PRIMARY KEY,
  "groupId" TEXT NOT NULL REFERENCES "PlanningGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "authorId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "operationId" UUID NOT NULL,
  "body" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "withdrawnAt" TIMESTAMPTZ(3),
  CONSTRAINT "PlanningGroupMessage_body_check" CHECK (
    ("withdrawnAt" IS NULL AND char_length("body") BETWEEN 1 AND 1000)
    OR ("withdrawnAt" IS NOT NULL AND "body" = '')
  )
);

CREATE UNIQUE INDEX "PlanningGroupMessage_groupId_authorId_operationId_key"
  ON "PlanningGroupMessage"("groupId", "authorId", "operationId");
CREATE INDEX "PlanningGroupMessage_groupId_createdAt_id_idx" ON "PlanningGroupMessage"("groupId", "createdAt", "id");
CREATE INDEX "PlanningGroupMessage_authorId_id_idx" ON "PlanningGroupMessage"("authorId", "id");
ALTER TABLE "PlanningGroupMessage" ENABLE ROW LEVEL SECURITY;
