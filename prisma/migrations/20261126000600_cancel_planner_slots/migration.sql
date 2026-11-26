BEGIN;
ALTER TABLE "PlannerSlot"
  ADD COLUMN "cancelledAt" TIMESTAMPTZ(3),
  DROP CONSTRAINT "PlannerSlot_no_overlap",
  ADD CONSTRAINT "PlannerSlot_no_overlap" EXCLUDE USING gist
    ("userId" WITH =, tstzrange("startsAt", "endsAt", '[)') WITH &&)
    WHERE ("cancelledAt" IS NULL);
COMMIT;
