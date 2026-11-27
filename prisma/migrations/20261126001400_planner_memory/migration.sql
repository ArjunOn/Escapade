ALTER TABLE "User" ADD COLUMN "plannerMemoryAllowed" BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE "PlannerMemory" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "interest" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "PlannerMemory_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PlannerMemory_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "PlannerMemory_userId_interest_key" ON "PlannerMemory"("userId", "interest");
CREATE INDEX "PlannerMemory_userId_expiresAt_idx" ON "PlannerMemory"("userId", "expiresAt");
ALTER TABLE "PlannerMemory" ENABLE ROW LEVEL SECURITY;
