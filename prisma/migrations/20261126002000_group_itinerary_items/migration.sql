CREATE TABLE "GroupItineraryItem" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "sourceSlotId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3) NOT NULL,
    "timeZone" TEXT NOT NULL,
    CONSTRAINT "GroupItineraryItem_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "GroupItineraryItem_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "PlanningGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "GroupItineraryItem_sourceSlotId_fkey" FOREIGN KEY ("sourceSlotId") REFERENCES "PlannerSlot"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "GroupItineraryItem_groupId_sourceSlotId_key" ON "GroupItineraryItem"("groupId", "sourceSlotId");
CREATE INDEX "GroupItineraryItem_groupId_startsAt_id_idx" ON "GroupItineraryItem"("groupId", "startsAt", "id");
CREATE INDEX "GroupItineraryItem_sourceSlotId_idx" ON "GroupItineraryItem"("sourceSlotId");
ALTER TABLE "GroupItineraryItem" ENABLE ROW LEVEL SECURITY;
