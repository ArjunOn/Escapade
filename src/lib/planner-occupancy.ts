import type { PrismaClient } from "@prisma/client";
import type { TravelStop } from "./deterministic-itinerary.ts";

export function readPlannerOccupancy(db: Pick<PrismaClient, "plannerSlot">, userId: string, from: Date, to: Date) {
  return db.plannerSlot.findMany({
    where: { userId, cancelledAt: null, startsAt: { lt: to }, endsAt: { gt: from } },
    select: { startsAt: true, endsAt: true },
    orderBy: [{ startsAt: "asc" }, { endsAt: "asc" }],
  });
}

export function readCatalogTravelStops(db: Pick<PrismaClient, "$queryRaw">, userId: string, from: Date, to: Date, includeSlotId?: string) {
  // The maximum straight-line trip at the local estimator's speed is under 21 days.
  const marginMs = 21 * 86_400_000;
  const earliest = new Date(from.getTime() - marginMs);
  const latest = new Date(to.getTime() + marginMs);
  // Approval IDs encode the catalog event in an internal, server-generated commitment ID.
  return db.$queryRaw<(TravelStop & { slotId: string })[]>`
    SELECT DISTINCT slot.id AS "slotId", slot."startsAt", slot."endsAt", event.lat, event.lng, event."isVirtual"
    FROM "PlannerSlot" slot
    JOIN "BudgetCommitment" commitment ON commitment."plannerSlotId" = slot.id
    JOIN "ExternalEvent" event ON event.id = substring(commitment.id FROM length('itinerary_' || slot.id || '_') + 1)
      AND starts_with(commitment.id, 'itinerary_' || slot.id || '_')
    WHERE slot."userId" = ${userId} AND slot."cancelledAt" IS NULL
      AND (slot.id = ${includeSlotId ?? null} OR (slot."startsAt" < ${latest} AND slot."endsAt" > ${earliest}))
      AND NOT event."isVirtual" AND event.lat IS NOT NULL AND event.lng IS NOT NULL
  `;
}
