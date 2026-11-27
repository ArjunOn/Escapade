CREATE TABLE "AccountDeletionRequest" (
    "id" UUID NOT NULL,
    "userId" TEXT NOT NULL,
    "requestedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelledAt" TIMESTAMPTZ(3),
    CONSTRAINT "AccountDeletionRequest_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AccountDeletionRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "AccountDeletionRequest_userId_requestedAt_idx" ON "AccountDeletionRequest"("userId", "requestedAt");
CREATE UNIQUE INDEX "AccountDeletionRequest_pending" ON "AccountDeletionRequest"("userId") WHERE "cancelledAt" IS NULL;
ALTER TABLE "AccountDeletionRequest" ENABLE ROW LEVEL SECURITY;
