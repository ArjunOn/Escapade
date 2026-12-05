ALTER TABLE "PlanningGroupReport" ADD COLUMN "escalatedAt" TIMESTAMP(3), ADD COLUMN "escalatedBySubject" UUID;
ALTER TABLE "PlanningGroupReport" ADD CONSTRAINT "PlanningGroupReport_escalation_pair_check"
  CHECK (("escalatedAt" IS NULL) = ("escalatedBySubject" IS NULL));
