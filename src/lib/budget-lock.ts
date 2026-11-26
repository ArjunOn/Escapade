import type { PrismaClient } from "@prisma/client";

export async function lockOwnedBudget(
  tx: Pick<PrismaClient, "$queryRaw">,
  userId: string,
  periodId: string,
) {
  const [row] = await tx.$queryRaw<{ id: string; startsAt: Date; endsAt: Date; currency: string }[]>`
    SELECT id, "startsAt", "endsAt", currency FROM "BudgetPeriod"
    WHERE id = ${periodId} AND "userId" = ${userId}
    FOR UPDATE
  `;
  return row ?? null;
}
