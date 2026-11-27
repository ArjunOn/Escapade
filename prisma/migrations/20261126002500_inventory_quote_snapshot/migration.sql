ALTER TABLE "MarketplaceInventory"
  ADD COLUMN currency CHAR(3),
  ADD COLUMN "unitPriceMinor" BIGINT,
  ADD CONSTRAINT "MarketplaceInventory_price_pair" CHECK (
    (currency IS NULL AND "unitPriceMinor" IS NULL)
    OR (currency IS NOT NULL AND currency ~ '^[A-Z]{3}$' AND "unitPriceMinor" IS NOT NULL AND "unitPriceMinor" >= 0)
  );

ALTER TABLE "InventoryHold"
  ADD COLUMN "quoteCurrency" CHAR(3),
  ADD COLUMN "quoteTotalMinor" BIGINT,
  ADD CONSTRAINT "InventoryHold_quote_pair" CHECK (
    ("quoteCurrency" IS NULL AND "quoteTotalMinor" IS NULL)
    OR ("quoteCurrency" IS NOT NULL AND "quoteCurrency" ~ '^[A-Z]{3}$' AND "quoteTotalMinor" IS NOT NULL AND "quoteTotalMinor" >= 0)
  );
