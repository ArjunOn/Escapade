ALTER TABLE "PlanningGroup" ADD COLUMN "suspendedAt" TIMESTAMP(3);
CREATE TABLE "PlanningGroupSafetyAction" (
  "groupId" TEXT NOT NULL,
  "operationId" UUID NOT NULL,
  "operatorSubject" UUID NOT NULL,
  "reportId" TEXT,
  "suspended" BOOLEAN NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PlanningGroupSafetyAction_pkey" PRIMARY KEY ("groupId", "operationId"),
  CONSTRAINT "PlanningGroupSafetyAction_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "PlanningGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "PlanningGroupSafetyAction_report_check" CHECK ("suspended" = ("reportId" IS NOT NULL))
);
ALTER TABLE "PlanningGroupSafetyAction" ENABLE ROW LEVEL SECURITY;
