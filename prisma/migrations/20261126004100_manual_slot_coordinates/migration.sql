ALTER TABLE "PlannerSlot" ADD COLUMN "lat" DOUBLE PRECISION, ADD COLUMN "lng" DOUBLE PRECISION;
ALTER TABLE "PlannerSlot" ADD CONSTRAINT "PlannerSlot_coordinates_check" CHECK (
  ("lat" IS NULL AND "lng" IS NULL) OR
  ("lat" IS NOT NULL AND "lng" IS NOT NULL AND "lat" BETWEEN -90 AND 90 AND "lng" BETWEEN -180 AND 180
    AND "customActivityId" IS NULL AND "catalogEventId" IS NULL)
);
