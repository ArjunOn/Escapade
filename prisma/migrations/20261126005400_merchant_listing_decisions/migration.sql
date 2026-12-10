CREATE TYPE "MerchantListingDecision" AS ENUM ('APPROVED', 'DECLINED');

ALTER TABLE "MerchantListingDraft"
  ADD COLUMN "reviewDecision" "MerchantListingDecision",
  ADD COLUMN "reviewedAt" TIMESTAMP(3),
  ADD COLUMN "reviewedBySubject" UUID,
  ADD CONSTRAINT "MerchantListingDraft_review_decision_check" CHECK (
    ("reviewDecision" IS NULL AND "reviewedAt" IS NULL AND "reviewedBySubject" IS NULL)
    OR ("reviewDecision" IS NOT NULL AND "reviewedAt" IS NOT NULL
      AND "reviewedBySubject" IS NOT NULL AND "submittedRevision" IS NOT NULL)
  );
