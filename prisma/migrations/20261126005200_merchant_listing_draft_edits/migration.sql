ALTER TABLE "MerchantListingDraft"
  ADD COLUMN revision INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "lastEditId" UUID,
  ADD COLUMN "creationFingerprint" TEXT;
