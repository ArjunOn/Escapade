UPDATE "ExternalEvent"
SET "isFree" = false
WHERE "sourceName" IN ('eventbrite', 'ticketmaster')
  AND "cost" = 0 AND "costMax" IS NULL AND "isFree";
