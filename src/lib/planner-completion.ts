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
) {
  const [row] = await db.$queryRaw<{ completedAt: Date; reflection: string | null }[]>`
    UPDATE "PlannerSlot"
    SET "completedAt" = COALESCE("completedAt", ${now}::timestamptz), reflection = ${reflection}
    WHERE id = ${id} AND "userId" = ${userId} AND "cancelledAt" IS NULL AND "startsAt" <= ${now}
    RETURNING "completedAt", reflection
  `;
  return row ?? null;
}
