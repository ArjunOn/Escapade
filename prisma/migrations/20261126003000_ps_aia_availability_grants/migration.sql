CREATE TABLE "PsAiaAvailabilityGrant" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "consumerId" TEXT NOT NULL,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "revokedAt" TIMESTAMPTZ(3),
    CONSTRAINT "PsAiaAvailabilityGrant_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PsAiaAvailabilityGrant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PsAiaAvailabilityGrant_window" CHECK ("endsAt" > "startsAt" AND "endsAt" - "startsAt" <= interval '168 hours'),
    CONSTRAINT "PsAiaAvailabilityGrant_expiry" CHECK ("expiresAt" > "createdAt" AND "expiresAt" - "createdAt" <= interval '168 hours')
);
CREATE INDEX "PsAiaAvailabilityGrant_userId_consumerId_idx" ON "PsAiaAvailabilityGrant"("userId", "consumerId");
ALTER TABLE "PsAiaAvailabilityGrant" ENABLE ROW LEVEL SECURITY;
