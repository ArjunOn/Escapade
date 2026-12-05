CREATE TYPE "PlanningGroupReportCategory" AS ENUM ('HARASSMENT', 'UNSAFE_ACTIVITY', 'PRIVACY', 'SPAM', 'OTHER');
CREATE TABLE "PlanningGroupReport" (
  "id" TEXT NOT NULL,
  "groupId" TEXT,
  "userId" TEXT NOT NULL,
  "category" "PlanningGroupReportCategory" NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PlanningGroupReport_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PlanningGroupReport_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "PlanningGroup"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "PlanningGroupReport_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "PlanningGroupReport_groupId_userId_category_key" ON "PlanningGroupReport"("groupId", "userId", "category");
CREATE INDEX "PlanningGroupReport_userId_id_idx" ON "PlanningGroupReport"("userId", "id");
ALTER TABLE "PlanningGroupReport" ENABLE ROW LEVEL SECURITY;
