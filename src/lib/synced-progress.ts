import type { Goal, PrismaClient } from "@prisma/client";

export function readGoalsWithProgress(db: Pick<PrismaClient, "$queryRaw">, userId: string, limit: number | null = null) {
  return db.$queryRaw<Goal[]>`
    SELECT g.id, g."userId", g.title, g.description, g.type, g.category, g."targetValue", g.unit,
      g.deadline, g."createdAt", g."updatedAt", g."syncedCompletion",
      CASE WHEN g."syncedCompletion" THEN LEAST(g."targetValue", checked.total)::float8 ELSE g."currentValue" END AS "currentValue",
      CASE WHEN g."syncedCompletion" AND g.status = 'active' AND checked.total >= g."targetValue"
        THEN 'completed' ELSE g.status END AS status
    FROM "Goal" g
    LEFT JOIN LATERAL (
      SELECT COUNT(*) AS total FROM "PlannerSlot" s
      WHERE g."syncedCompletion" AND s."userId" = g."userId"
        AND s."completedAt" >= (g."createdAt" AT TIME ZONE 'UTC')
        AND (g.deadline IS NULL OR s."completedAt" <= (g.deadline AT TIME ZONE 'UTC'))
    ) checked ON true
    WHERE g."userId" = ${userId}
    ORDER BY g."createdAt" DESC, g.id
    LIMIT ${limit}
  `;
}

export async function readCompletionSummary(
  db: Pick<PrismaClient, "$queryRaw">, userId: string, from: Date, to: Date,
) {
  const [summary] = await db.$queryRaw<{ scheduled: number; completed: number }[]>`
    SELECT COUNT(*)::int AS scheduled, COUNT("completedAt")::int AS completed
    FROM "PlannerSlot"
    WHERE "userId" = ${userId} AND "cancelledAt" IS NULL AND "startsAt" >= ${from} AND "startsAt" < ${to}
  `;
  return summary;
}
