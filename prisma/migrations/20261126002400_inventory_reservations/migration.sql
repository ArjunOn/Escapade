ALTER TABLE "InventoryHold"
  ADD COLUMN "confirmedAt" TIMESTAMPTZ(3),
  ADD COLUMN "cancelledAt" TIMESTAMPTZ(3),
  ADD CONSTRAINT "InventoryHold_reservation_state" CHECK (
    ("confirmedAt" IS NULL OR ("releasedAt" IS NULL AND "confirmedAt" < "expiresAt"))
    AND ("cancelledAt" IS NULL OR ("confirmedAt" IS NOT NULL AND "cancelledAt" >= "confirmedAt"))
  );
