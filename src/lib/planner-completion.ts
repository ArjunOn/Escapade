import type { PrismaClient } from "@prisma/client";

export function parseReflection(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { reflection } = value as Record<string, unknown>;
  if (reflection === null) return { reflection: null };
  if (typeof reflection !== "string" || reflection.trim().length > 3000 || reflection.includes("\u0000")) return null;
  return { reflection: reflection.trim() || null };
}

export function readSlotCompletion(db: Pick<PrismaClient, "plannerSlot">, userId: string, id: string) {
  return db.plannerSlot.findFirst({
    where: { userId, id, cancelledAt: null },
    select: { completedAt: true, reflection: true },
  });
}

export async function completePlannerSlot(
  db: Pick<PrismaClient, "$queryRaw">, userId: string, id: string, reflection: string | null, now: Date,
  previousReflection?: string | null, revision?: number,
) {
  const [row] = await db.$queryRaw<{ completedAt: Date; reflection: string | null }[]>`
    UPDATE "PlannerSlot"
    SET "completedAt" = COALESCE("completedAt", ${now}::timestamptz), reflection = ${reflection}
    WHERE id = ${id} AND "userId" = ${userId} AND "cancelledAt" IS NULL AND "startsAt" <= ${now}
      AND (${revision ?? null}::int IS NULL OR revision = ${revision ?? null}::int)
      AND (${previousReflection === undefined} OR reflection IS NOT DISTINCT FROM ${previousReflection ?? null}
        OR reflection IS NOT DISTINCT FROM ${reflection})
    RETURNING "completedAt", reflection
  `;
  return row ?? null;
}

export async function markPlannerSlotComplete(
  db: Pick<PrismaClient, "$queryRaw" | "plannerSlot">, userId: string, id: string, now: Date, revision?: number,
) {
  const [row] = await db.$queryRaw<{ completedAt: Date }[]>`
    UPDATE "PlannerSlot"
    SET "completedAt" = COALESCE("completedAt", ${now}::timestamptz)
    WHERE id = ${id} AND "userId" = ${userId} AND "cancelledAt" IS NULL AND "startsAt" <= ${now}
      AND (${revision ?? null}::int IS NULL OR revision = ${revision ?? null}::int)
    RETURNING "completedAt"
  `;
  if (row) return row;
  const current = revision === undefined ? null : await db.plannerSlot.findFirst({
    where: { id, userId, cancelledAt: null }, select: { revision: true },
  });
  return current && current.revision !== revision ? "stale" : null;
}
