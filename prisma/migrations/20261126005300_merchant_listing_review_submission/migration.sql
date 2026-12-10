ALTER TABLE "MerchantListingDraft"
  ADD COLUMN "submittedRevision" INTEGER,
  ADD CONSTRAINT "MerchantListingDraft_submitted_revision_check"
    CHECK ("submittedRevision" IS NULL OR ("submittedRevision" = revision AND "withdrawnAt" IS NULL));
