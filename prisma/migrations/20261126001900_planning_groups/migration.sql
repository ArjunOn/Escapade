CREATE TYPE "PlanningGroupRole" AS ENUM ('VIEWER', 'EDITOR');
CREATE TYPE "PlanningGroupMembershipState" AS ENUM ('INVITED', 'ACTIVE', 'REVOKED');

CREATE TABLE "PlanningGroup" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    CONSTRAINT "PlanningGroup_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PlanningGroup_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "PlanningGroupMember" (
    "groupId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "invitationId" UUID NOT NULL,
    "role" "PlanningGroupRole" NOT NULL,
    "state" "PlanningGroupMembershipState" NOT NULL DEFAULT 'INVITED',
    CONSTRAINT "PlanningGroupMember_pkey" PRIMARY KEY ("groupId", "userId"),
    CONSTRAINT "PlanningGroupMember_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "PlanningGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PlanningGroupMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "PlanningGroup_ownerId_idx" ON "PlanningGroup"("ownerId");
CREATE INDEX "PlanningGroupMember_userId_state_idx" ON "PlanningGroupMember"("userId", "state");
ALTER TABLE "PlanningGroup" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PlanningGroupMember" ENABLE ROW LEVEL SECURITY;
