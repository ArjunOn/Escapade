ALTER TABLE "PlannerSlot" ADD COLUMN "catalogEventId" TEXT;

-- Recover catalog associations from owned, server-generated itinerary commitments.
WITH recovered AS (
  SELECT slot.id AS "slotId", min(event.id) AS "eventId"
  FROM "PlannerSlot" slot
  JOIN "BudgetCommitment" commitment ON commitment."plannerSlotId" = slot.id
  JOIN "BudgetPeriod" period ON period.id = commitment."periodId" AND period."userId" = slot."userId"
  JOIN "ExternalEvent" event ON event.id = substring(commitment.id FROM length('itinerary_' || slot.id || '_') + 1)
    AND starts_with(commitment.id, 'itinerary_' || slot.id || '_')
  GROUP BY slot.id
  HAVING count(DISTINCT event.id) = 1
)
UPDATE "PlannerSlot" slot
SET "catalogEventId" = recovered."eventId"
FROM recovered
WHERE slot.id = recovered."slotId";

CREATE INDEX "PlannerSlot_catalogEventId_idx" ON "PlannerSlot"("catalogEventId");
ALTER TABLE "PlannerSlot" ADD CONSTRAINT "PlannerSlot_catalogEventId_fkey"
  FOREIGN KEY ("catalogEventId") REFERENCES "ExternalEvent"("id") ON DELETE SET NULL ON UPDATE CASCADE;
