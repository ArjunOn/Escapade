import type { PrismaClient } from "@prisma/client";

export async function invalidateProviderEventCheck(
  db: Pick<PrismaClient, "externalEvent">,
  sourceName: "eventbrite" | "ticketmaster",
  sourceId: unknown,
) {
  if (typeof sourceId !== "string" || !sourceId.trim()) return;
  await db.externalEvent.updateMany({
    where: { sourceName, sourceId, sourceCheckedAt: { not: null } },
    data: { sourceCheckedAt: null },
  });
}
