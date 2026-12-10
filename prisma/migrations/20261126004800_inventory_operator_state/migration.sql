ALTER TABLE "MarketplaceInventory" ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;
CREATE TABLE "MarketplaceInventoryStateChange" (
  "inventoryId" TEXT NOT NULL,
  "operationId" UUID NOT NULL,
  "operatorSubject" UUID NOT NULL,
  "expectedRevision" INTEGER NOT NULL,
  active BOOLEAN NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MarketplaceInventoryStateChange_pkey" PRIMARY KEY ("inventoryId", "operationId"),
  CONSTRAINT "MarketplaceInventoryStateChange_inventoryId_fkey" FOREIGN KEY ("inventoryId") REFERENCES "MarketplaceInventory"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
ALTER TABLE "MarketplaceInventoryStateChange" ENABLE ROW LEVEL SECURITY;
