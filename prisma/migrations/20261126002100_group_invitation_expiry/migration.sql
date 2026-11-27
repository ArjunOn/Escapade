ALTER TABLE "PlanningGroupMember" ADD COLUMN "invitationExpiresAt" TIMESTAMPTZ(3);
UPDATE "PlanningGroupMember" SET "state" = 'REVOKED' WHERE "state" = 'INVITED';
ALTER TABLE "PlanningGroupMember"
  ADD CONSTRAINT "PlanningGroupMember_invite_expiry" CHECK (
    ("state" = 'INVITED') = ("invitationExpiresAt" IS NOT NULL)
  );
