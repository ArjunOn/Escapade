CREATE TABLE "PsAiaAvailabilityAccess" (
    "id" TEXT NOT NULL,
    "grantId" TEXT NOT NULL,
    "accessedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "PsAiaAvailabilityAccess_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PsAiaAvailabilityAccess_grantId_fkey" FOREIGN KEY ("grantId") REFERENCES "PsAiaAvailabilityGrant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "PsAiaAvailabilityAccess_grantId_accessedAt_id_idx" ON "PsAiaAvailabilityAccess"("grantId", "accessedAt", "id");
ALTER TABLE "PsAiaAvailabilityAccess" ENABLE ROW LEVEL SECURITY;
