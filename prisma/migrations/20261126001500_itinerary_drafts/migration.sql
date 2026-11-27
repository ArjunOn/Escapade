CREATE TABLE "ItineraryDraft" (
    "id" UUID NOT NULL,
    "userId" TEXT NOT NULL,
    "budgetId" TEXT NOT NULL,
    "items" JSONB NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "ItineraryDraft_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ItineraryDraft_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ItineraryDraft_budgetId_fkey" FOREIGN KEY ("budgetId") REFERENCES "BudgetPeriod"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "ItineraryDraft_userId_expiresAt_idx" ON "ItineraryDraft"("userId", "expiresAt");
ALTER TABLE "ItineraryDraft" ENABLE ROW LEVEL SECURITY;
