-- CreateTable
CREATE TABLE "PlannerSlot" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "operationId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3) NOT NULL,
    "timeZone" TEXT NOT NULL,

    CONSTRAINT "PlannerSlot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PlannerSlot_userId_startsAt_id_idx" ON "PlannerSlot"("userId", "startsAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PlannerSlot_userId_operationId_key" ON "PlannerSlot"("userId", "operationId");

-- AddForeignKey
ALTER TABLE "PlannerSlot" ADD CONSTRAINT "PlannerSlot_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "PlannerSlot"
  ADD CONSTRAINT "PlannerSlot_valid_interval" CHECK ("startsAt" < "endsAt"),
  ADD CONSTRAINT "PlannerSlot_no_overlap" EXCLUDE USING gist
    ("userId" WITH =, tstzrange("startsAt", "endsAt", '[)') WITH &&);
