CREATE TYPE "PlannerTravelMode" AS ENUM ('standard', 'walk', 'bicycle');
ALTER TABLE "PlannerPreference" ADD COLUMN "travelMode" "PlannerTravelMode" NOT NULL DEFAULT 'standard';
