ALTER TABLE "PlanningGroupReport" ADD COLUMN "reviewedAt" TIMESTAMP(3), ADD COLUMN "reviewedBySubject" UUID;
ALTER TABLE "PlanningGroupReport" ADD CONSTRAINT "PlanningGroupReport_review_pair_check"
  CHECK (("reviewedAt" IS NULL) = ("reviewedBySubject" IS NULL));
CREATE INDEX "PlanningGroupReport_reviewedAt_id_idx" ON "PlanningGroupReport"("reviewedAt", "id");
