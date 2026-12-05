import type { PrismaClient } from "@prisma/client";
import { hasPlanningGroupPermission, lockPlanningGroup } from "./planning-group.ts";

const sharedFields = { id: true, title: true, startsAt: true, endsAt: true, timeZone: true } as const;

export async function listGroupItinerary(
  db: Pick<PrismaClient, "$transaction">, groupId: string, actorId: string, from: Date, to: Date, take?: number,
) {
  return db.$transaction(async tx => {
    const [group] = await lockPlanningGroup(tx, groupId);
    if (!group || !await hasPlanningGroupPermission(tx, groupId, actorId, "read")) return null;
    const items = await tx.groupItineraryItem.findMany({
      where: { groupId, startsAt: { lt: to }, endsAt: { gt: from },
        sourceSlot: { cancelledAt: null, user: { privatePlanningGroupAllowed: true, adultEligibilityVerified: true, authUserId: { not: null } } } },
      take, orderBy: [{ startsAt: "asc" }, { id: "asc" }],
      select: { ...sharedFields, sourceSlot: { select: { userId: true } } },
    });
    return items.map(({ sourceSlot, ...item }) => ({
      ...item, canRetract: group.ownerId === actorId || sourceSlot.userId === actorId,
    }));
  });
}

export async function shareOwnedPlannerSlot(
  db: Pick<PrismaClient, "$transaction">, groupId: string, actorId: string, slotId: string,
) {
  return db.$transaction(async tx => {
    if (!(await lockPlanningGroup(tx, groupId)).length ||
        !await hasPlanningGroupPermission(tx, groupId, actorId, "edit")) return null;
    const slot = await tx.plannerSlot.findFirst({
      where: { id: slotId, userId: actorId, cancelledAt: null },
      select: { title: true, startsAt: true, endsAt: true, timeZone: true },
    });
    if (!slot) return null;
    const key = { groupId, sourceSlotId: slotId };
    return tx.groupItineraryItem.upsert({
      where: { groupId_sourceSlotId: key }, create: { ...key, ...slot }, update: {}, select: sharedFields,
    });
  });
}

export async function removeGroupItineraryItem(
  db: Pick<PrismaClient, "$transaction">, groupId: string, actorId: string, itemId: string,
) {
  return db.$transaction(async tx => {
    const [group] = await lockPlanningGroup(tx, groupId);
    if (!group || !await tx.user.findFirst({ where: { id: actorId, authUserId: { not: null } }, select: { id: true } })) {
      return false;
    }
    const result = await tx.groupItineraryItem.deleteMany({
      where: { id: itemId, groupId, ...(group.ownerId !== actorId && { sourceSlot: { userId: actorId } }) },
    });
    return result.count === 1;
  });
}
