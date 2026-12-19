BEGIN;
SET LOCAL search_path = pg_temp, pg_catalog;

CREATE TEMP TABLE "ExternalEvent" (
  id text PRIMARY KEY,
  "cost" double precision NOT NULL DEFAULT 0,
  "costMax" double precision,
  currency text NOT NULL DEFAULT 'USD'
);
INSERT INTO "ExternalEvent" (id, "cost", "costMax", currency) VALUES
  ('usd-exact', 14.99, NULL, 'USD'),
  ('usd-range', 5, 25, 'USD'),
  ('jpy-exact', 1250, NULL, 'JPY'),
  ('kwd-exact', 1.234, NULL, 'KWD');

\ir ../prisma/migrations/20261212000200_external_event_exact_prices/migration.sql

DO $check$
BEGIN
  IF (SELECT "costMinor" FROM "ExternalEvent" WHERE id = 'usd-exact') <> 1499
     OR (SELECT "costMinor" FROM "ExternalEvent" WHERE id = 'usd-range') <> 500
     OR (SELECT "costMaxMinor" FROM "ExternalEvent" WHERE id = 'usd-range') <> 2500
     OR (SELECT "costMinor" FROM "ExternalEvent" WHERE id = 'jpy-exact') <> 1250
     OR (SELECT "costMinor" FROM "ExternalEvent" WHERE id = 'kwd-exact') <> 1234
     OR EXISTS (SELECT 1 FROM information_schema.columns
       WHERE table_schema = current_schema() AND table_name = 'ExternalEvent' AND column_name IN ('cost', 'costMax')) THEN
    RAISE EXCEPTION 'Legacy catalog prices did not convert to exact minor units';
  END IF;
END;
$check$;

DROP TABLE "ExternalEvent";
CREATE TEMP TABLE "ExternalEvent" (
  id text PRIMARY KEY,
  "cost" double precision NOT NULL DEFAULT 0,
  "costMax" double precision,
  currency text NOT NULL DEFAULT 'USD'
);
INSERT INTO "ExternalEvent" (id, "cost", currency) VALUES ('invalid-sub-cent', 15.001, 'USD');
SAVEPOINT invalid_price_migration;
\set ON_ERROR_STOP off
\ir ../prisma/migrations/20261212000200_external_event_exact_prices/migration.sql
\set ON_ERROR_STOP on
ROLLBACK TO SAVEPOINT invalid_price_migration;

DO $check$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
       WHERE table_schema = current_schema() AND table_name = 'ExternalEvent' AND column_name = 'cost')
     OR EXISTS (SELECT 1 FROM information_schema.columns
       WHERE table_schema = current_schema() AND table_name = 'ExternalEvent' AND column_name = 'costMinor') THEN
    RAISE EXCEPTION 'A legacy sub-minor price was migrated or partially changed';
  END IF;
END;
$check$;

UPDATE "ExternalEvent" SET "cost" = 1, currency = 'ZZZ' WHERE id = 'invalid-sub-cent';
SAVEPOINT unsupported_price_migration;
\set ON_ERROR_STOP off
\ir ../prisma/migrations/20261212000200_external_event_exact_prices/migration.sql
\set ON_ERROR_STOP on
ROLLBACK TO SAVEPOINT unsupported_price_migration;

DO $check$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
       WHERE table_schema = current_schema() AND table_name = 'ExternalEvent' AND column_name = 'cost')
     OR EXISTS (SELECT 1 FROM information_schema.columns
       WHERE table_schema = current_schema() AND table_name = 'ExternalEvent' AND column_name = 'costMinor') THEN
    RAISE EXCEPTION 'An unsupported currency price was migrated or partially changed';
  END IF;
END;
$check$;

ROLLBACK;
