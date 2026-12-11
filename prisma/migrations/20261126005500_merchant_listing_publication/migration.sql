ALTER TABLE "MerchantListingDraft"
  ADD COLUMN "publishedAt" TIMESTAMP(3),
  ADD COLUMN "publicationVersion" INTEGER NOT NULL DEFAULT 0,
  ADD CONSTRAINT "MerchantListingDraft_published_review_check" CHECK (
    "publishedAt" IS NULL OR ("reviewDecision" IS NOT DISTINCT FROM 'APPROVED'::"MerchantListingDecision"
      AND "submittedRevision" IS NOT NULL AND "withdrawnAt" IS NULL)
  );

CREATE INDEX "MerchantListingDraft_published_id_idx" ON "MerchantListingDraft" (id)
  WHERE "publishedAt" IS NOT NULL;
