CREATE TABLE "MarketplaceInventory" (
    "id" TEXT NOT NULL,
    "capacity" INTEGER NOT NULL CHECK ("capacity" >= 0),
    "active" BOOLEAN NOT NULL DEFAULT FALSE,
    CONSTRAINT "MarketplaceInventory_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "InventoryHold" (
    "id" TEXT NOT NULL,
    "inventoryId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "operationId" UUID NOT NULL,
    "quantity" INTEGER NOT NULL CHECK ("quantity" BETWEEN 1 AND 100),
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "releasedAt" TIMESTAMPTZ(3),
    CONSTRAINT "InventoryHold_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "InventoryHold_inventoryId_fkey" FOREIGN KEY ("inventoryId") REFERENCES "MarketplaceInventory"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "InventoryHold_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "InventoryHold_inventoryId_userId_operationId_key" ON "InventoryHold"("inventoryId", "userId", "operationId");
CREATE INDEX "InventoryHold_inventoryId_expiresAt_idx" ON "InventoryHold"("inventoryId", "expiresAt");
CREATE INDEX "InventoryHold_userId_idx" ON "InventoryHold"("userId");
ALTER TABLE "MarketplaceInventory" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "InventoryHold" ENABLE ROW LEVEL SECURITY;
