import type { PrismaClient } from "@prisma/client";

export function readPlannerOccupancy(db: Pick<PrismaClient, "plannerSlot">, userId: string, from: Date, to: Date) {
  return db.plannerSlot.findMany({
    where: { userId, cancelledAt: null, startsAt: { lt: to }, endsAt: { gt: from } },
    select: { startsAt: true, endsAt: true },
    orderBy: [{ startsAt: "asc" }, { endsAt: "asc" }],
  });
}
