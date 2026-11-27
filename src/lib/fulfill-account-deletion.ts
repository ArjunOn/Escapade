import type { PrismaClient } from "@prisma/client";

// Internal operation. The caller must first verify identity deactivation and authorize fulfillment.
export async function deleteRequestedApplicationAccount(
  db: Pick<PrismaClient, "$transaction">, userId: string, deactivatedSubject: string, requestId: string,
) {
  return db.$transaction(async tx => {
    const [owner] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "User" WHERE id = ${userId} AND "authUserId" = ${deactivatedSubject} FOR UPDATE
    `;
    if (!owner) return false;
    const pending = await tx.accountDeletionRequest.findFirst({
      where: { id: requestId, userId, cancelledAt: null }, select: { id: true },
    });
    if (!pending) return false;

    // Remove shared allocations as a unit so remaining shares cannot represent an incomplete split.
    await tx.groupExpenseAllocation.deleteMany({ where: { shares: { some: { userId } } } });
    await tx.plannedActivity.deleteMany({ where: { OR: [{ weekend: { userId } }, { activity: { userId } }] } });
    await tx.weekend.deleteMany({ where: { userId } });
    await tx.activity.deleteMany({ where: { userId } });
    await tx.budgetLog.deleteMany({ where: { userId } });
    await tx.engagementMetric.deleteMany({ where: { userId } });
    await tx.aiLog.deleteMany({ where: { userId } });
    await tx.user.delete({ where: { id: userId }, select: { id: true } });
    return true;
  });
}
