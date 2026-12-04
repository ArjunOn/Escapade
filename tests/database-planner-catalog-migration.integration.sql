BEGIN;
SET LOCAL search_path = pg_temp, pg_catalog;

CREATE TEMP TABLE "PlannerSlot" (id text PRIMARY KEY, "userId" text NOT NULL);
CREATE TEMP TABLE "BudgetPeriod" (id text PRIMARY KEY, "userId" text NOT NULL);
CREATE TEMP TABLE "BudgetCommitment" (id text PRIMARY KEY, "periodId" text NOT NULL, "plannerSlotId" text NOT NULL);
CREATE TEMP TABLE "ExternalEvent" (id text PRIMARY KEY);

INSERT INTO "PlannerSlot" VALUES
  ('owned_slot', 'owner'), ('foreign_slot', 'owner'), ('ambiguous_slot', 'owner'),
  ('missing_slot', 'owner'), ('unlinked_slot', 'owner');
INSERT INTO "BudgetPeriod" VALUES ('owned-period', 'owner'), ('foreign-period', 'other');
INSERT INTO "ExternalEvent" VALUES ('venue_with_underscores'), ('second-venue');
INSERT INTO "BudgetCommitment" VALUES
  ('itinerary_owned_slot_venue_with_underscores', 'owned-period', 'owned_slot'),
  ('itinerary_foreign_slot_venue_with_underscores', 'foreign-period', 'foreign_slot'),
  ('itinerary_ambiguous_slot_venue_with_underscores', 'owned-period', 'ambiguous_slot'),
  ('itinerary_ambiguous_slot_second-venue', 'owned-period', 'ambiguous_slot'),
  ('itinerary_missing_slot_absent-venue', 'owned-period', 'missing_slot'),
  ('manual_unlinked_slot_second-venue', 'owned-period', 'unlinked_slot');

\ir ../prisma/migrations/20261126003900_planner_catalog_event_link/migration.sql

DO $check$
BEGIN
  IF (SELECT "catalogEventId" FROM "PlannerSlot" WHERE id = 'owned_slot') IS DISTINCT FROM 'venue_with_underscores' THEN
    RAISE EXCEPTION 'The owned legacy slot did not retain its venue';
  END IF;
  IF EXISTS (SELECT 1 FROM "PlannerSlot" WHERE id <> 'owned_slot' AND "catalogEventId" IS NOT NULL) THEN
    RAISE EXCEPTION 'An unverified legacy venue link was created';
  END IF;
END;
$check$;

DELETE FROM "ExternalEvent" WHERE id = 'venue_with_underscores';
DO $check$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "PlannerSlot" WHERE id = 'owned_slot' AND "catalogEventId" IS NULL) THEN
    RAISE EXCEPTION 'Removing a listing did not preserve and unlink its slot';
  END IF;
  IF (SELECT count(*) FROM "BudgetCommitment") <> 6 THEN
    RAISE EXCEPTION 'The migration changed the number of budget commitments';
  END IF;
END;
$check$;

ROLLBACK;
