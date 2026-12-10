CREATE TABLE "MerchantListingDraft" (
  id TEXT NOT NULL,
  "applicationId" TEXT NOT NULL,
  "operationId" UUID NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "withdrawnAt" TIMESTAMP(3),
  CONSTRAINT "MerchantListingDraft_pkey" PRIMARY KEY (id),
  CONSTRAINT "MerchantListingDraft_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "MerchantApplication"(id) ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "MerchantListingDraft_applicationId_operationId_key" ON "MerchantListingDraft"("applicationId", "operationId");
CREATE INDEX "MerchantListingDraft_applicationId_id_idx" ON "MerchantListingDraft"("applicationId", id);
ALTER TABLE "MerchantListingDraft" ENABLE ROW LEVEL SECURITY;
