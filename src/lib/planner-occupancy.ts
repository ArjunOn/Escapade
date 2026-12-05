import type { PrismaClient } from "@prisma/client";
import type { TravelStop } from "./deterministic-itinerary.ts";
import { travelTimeMs, type TravelMode } from "./planner-travel-mode.ts";

export function readPlannerOccupancy(db: Pick<PrismaClient, "plannerSlot">, userId: string, from: Date, to: Date) {
  return db.plannerSlot.findMany({
    where: { userId, cancelledAt: null, startsAt: { lt: to }, endsAt: { gt: from } },
    select: { startsAt: true, endsAt: true },
    orderBy: [{ startsAt: "asc" }, { endsAt: "asc" }],
  });
}

export function readPlannerTravelStops(
  db: Pick<PrismaClient, "$queryRaw">, userId: string, from: Date, to: Date, mode: TravelMode, includeSlotId?: string,
) {
  const marginMs = travelTimeMs(12_438, mode);
  const earliest = new Date(from.getTime() - marginMs);
  const latest = new Date(to.getTime() + marginMs);
  return db.$queryRaw<(TravelStop & { slotId: string })[]>`
    SELECT slot.id AS "slotId", slot."startsAt", slot."endsAt",
      COALESCE(slot.lat, event.lat, activity.lat) AS lat, COALESCE(slot.lng, event.lng, activity.lng) AS lng, false AS "isVirtual"
    FROM "PlannerSlot" slot
    LEFT JOIN "ExternalEvent" event ON event.id = slot."catalogEventId"
    LEFT JOIN "Activity" activity ON activity.id = slot."customActivityId" AND activity."userId" = slot."userId"
    WHERE slot."userId" = ${userId} AND slot."cancelledAt" IS NULL
      AND (slot.id = ${includeSlotId ?? null} OR (slot."startsAt" < ${latest} AND slot."endsAt" > ${earliest}))
      AND ((NOT event."isVirtual" AND event.lat IS NOT NULL AND event.lng IS NOT NULL)
        OR (activity.lat IS NOT NULL AND activity.lng IS NOT NULL)
        OR (slot.lat IS NOT NULL AND slot.lng IS NOT NULL))
  `;
}
