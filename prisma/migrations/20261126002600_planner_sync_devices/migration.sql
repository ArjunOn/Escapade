CREATE TABLE "PlannerSyncDevice" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "revokedAt" TIMESTAMPTZ(3),
    CONSTRAINT "PlannerSyncDevice_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PlannerSyncDevice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PlannerSyncDevice_expiry" CHECK ("expiresAt" > "createdAt")
);

CREATE UNIQUE INDEX "PlannerSyncDevice_tokenHash_key" ON "PlannerSyncDevice"("tokenHash");
CREATE INDEX "PlannerSyncDevice_userId_createdAt_idx" ON "PlannerSyncDevice"("userId", "createdAt");
ALTER TABLE "PlannerSyncDevice" ENABLE ROW LEVEL SECURITY;
