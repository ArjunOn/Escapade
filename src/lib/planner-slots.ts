import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";

function parseInstant(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString() === value ? date : null;
}

export function parsePlannerSlot(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { operationId, title, startsAt, endsAt, timeZone } = value as Record<string, unknown>;
  if (typeof operationId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(operationId) ||
      typeof title !== "string" || !title.trim() || title.trim().length > 160 ||
      typeof timeZone !== "string" || !/^[A-Za-z][A-Za-z0-9_+/\-]{0,79}$/.test(timeZone)) return null;
  const start = parseInstant(startsAt);
  const end = parseInstant(endsAt);
  if (!start || !end || start >= end) return null;
  try {
    const canonicalZone = new Intl.DateTimeFormat("en", { timeZone }).resolvedOptions().timeZone;
    return { operationId, title: title.trim(), startsAt: start, endsAt: end, timeZone: canonicalZone };
  } catch {
    return null;
  }
}

export async function createPlannerSlot(
  db: Pick<PrismaClient, "$transaction">,
  userId: string,
  input: NonNullable<ReturnType<typeof parsePlannerSlot>>,
) {
  try {
    return await db.$transaction(async tx => {
      const { operationId, title, startsAt, endsAt, timeZone } = input;
      const inserted = await tx.$executeRaw`
        INSERT INTO "PlannerSlot" (id, "userId", "operationId", title, "startsAt", "endsAt", "timeZone")
        VALUES (${randomUUID()}, ${userId}, ${operationId}, ${title}, ${startsAt}, ${endsAt}, ${timeZone})
        ON CONFLICT ("userId", "operationId") DO NOTHING
      `;
      const slot = await tx.plannerSlot.findUniqueOrThrow({
        where: { userId_operationId: { userId, operationId } },
        omit: { userId: true },
      });
      if (slot.title !== title || slot.startsAt.getTime() !== startsAt.getTime() ||
          slot.endsAt.getTime() !== endsAt.getTime() || slot.timeZone !== timeZone) {
        return { outcome: "conflict" } as const;
      }
      return { outcome: "saved", created: inserted === 1, slot } as const;
    }, { isolationLevel: "ReadCommitted" });
  } catch (error) {
    if (error instanceof Error && "meta" in error && error.meta &&
        typeof error.meta === "object" && "code" in error.meta && error.meta.code === "23P01") {
      return { outcome: "overlap" } as const;
    }
    throw error;
  }
}
