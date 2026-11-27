import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { runPlannerMutation, type PlannerReplayCredential } from "./planner-sync-device.ts";

function parseInstant(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString() === value ? date : null;
}

export function parsePlannerSlot(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { operationId, title, startsAt, endsAt, timeZone, customActivityId } = value as Record<string, unknown>;
  if (typeof operationId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(operationId) ||
      typeof title !== "string" || !title.trim() || title.trim().length > 160 ||
      typeof timeZone !== "string" || !/^[A-Za-z][A-Za-z0-9_+/\-]{0,79}$/.test(timeZone)) return null;
  if (customActivityId !== undefined && (typeof customActivityId !== "string" || !/^[A-Za-z0-9_-]{1,120}$/.test(customActivityId))) return null;
  const start = parseInstant(startsAt);
  const end = parseInstant(endsAt);
  if (!start || !end || start >= end) return null;
  try {
    const canonicalZone = new Intl.DateTimeFormat("en", { timeZone }).resolvedOptions().timeZone;
    return { operationId, title: title.trim(), startsAt: start, endsAt: end, timeZone: canonicalZone, customActivityId: typeof customActivityId === "string" ? customActivityId : null };
  } catch {
    return null;
  }
}

export async function createPlannerSlot(
  db: Pick<PrismaClient, "$transaction">,
  userId: string,
  input: NonNullable<ReturnType<typeof parsePlannerSlot>>,
  credential?: PlannerReplayCredential,
) {
  try {
    const result = await runPlannerMutation(db, userId, credential, async tx => {
      const { operationId, startsAt, endsAt, timeZone, customActivityId } = input;
      let title = input.title;
      if (customActivityId) {
        const activity = await tx.activity.findFirst({
          where: { id: customActivityId, userId, operationId: { not: null } }, select: { title: true },
        });
        if (!activity) return { outcome: "activity_missing" } as const;
        title = activity.title;
      }
      const inserted = await tx.$executeRaw`
        INSERT INTO "PlannerSlot" (id, "userId", "operationId", title, "startsAt", "endsAt", "timeZone", "customActivityId")
        VALUES (${randomUUID()}, ${userId}, ${operationId}, ${title}, ${startsAt}, ${endsAt}, ${timeZone}, ${customActivityId})
        ON CONFLICT ("userId", "operationId") DO NOTHING
      `;
      const slot = await tx.plannerSlot.findUniqueOrThrow({
        where: { userId_operationId: { userId, operationId } },
        omit: { userId: true, reflection: true },
      });
      if (slot.cancelledAt) return { outcome: "cancelled" } as const;
      if (slot.customActivityId !== customActivityId || slot.title !== title || slot.startsAt.getTime() !== startsAt.getTime() ||
          slot.endsAt.getTime() !== endsAt.getTime() || slot.timeZone !== timeZone) {
        return { outcome: "conflict" } as const;
      }
      return { outcome: "saved", created: inserted === 1, slot } as const;
    });
    return result.authorized ? result.value : { outcome: "device_required" } as const;
  } catch (error) {
    if (error instanceof Error && "meta" in error && error.meta &&
        typeof error.meta === "object" && "code" in error.meta && error.meta.code === "23P01") {
      return { outcome: "overlap" } as const;
    }
    throw error;
  }
}

export function parsePlannerRange(search: URLSearchParams) {
  const from = parseInstant(search.get("from"));
  const to = parseInstant(search.get("to"));
  const after = search.get("after");
  if (!from || !to || from >= to || to.getTime() - from.getTime() > 31 * 86_400_000 ||
      (after !== null && !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(after))) return null;
  return { from, to, after };
}

export async function listPlannerSlots(
  db: Pick<PrismaClient, "plannerSlot">,
  userId: string,
  range: NonNullable<ReturnType<typeof parsePlannerRange>>,
) {
  const { from, to, after } = range;
  const filter = { userId, startsAt: { lt: to }, endsAt: { gt: from } };
  const anchor = after ? await db.plannerSlot.findFirst({
    where: { ...filter, id: after }, select: { id: true, startsAt: true },
  }) : null;
  if (after && !anchor) return null;
  const limit = 50;
  const rows = await db.plannerSlot.findMany({
    where: { ...filter, cancelledAt: null, ...(anchor && { OR: [
      { startsAt: { gt: anchor.startsAt } },
      { startsAt: anchor.startsAt, id: { gt: anchor.id } },
    ] }) },
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    omit: { userId: true, reflection: true },
    take: limit + 1,
    include: { commitments: {
      where: { cancelledAt: null, period: { userId } },
      take: 1,
      select: { amountMinor: true, period: { select: { currency: true } }, expense: { select: { id: true } } },
    } },
  });
  const slots = rows.slice(0, limit).map(({ commitments, ...slot }) => {
    const commitment = commitments[0];
    return { ...slot, budget: commitment ? {
      amountMinor: commitment.amountMinor.toString(), currency: commitment.period.currency,
      settled: Boolean(commitment.expense),
    } : null };
  });
  return { slots, nextCursor: rows.length > limit ? slots[limit - 1].id : null };
}

export async function cancelPlannerSlot(db: Pick<PrismaClient, "plannerSlot">, userId: string, id: string) {
  const cancelled = await db.plannerSlot.updateMany({
    where: { id, userId, cancelledAt: null, completedAt: null }, data: { cancelledAt: new Date() },
  });
  if (cancelled.count) return "cancelled";
  const slot = await db.plannerSlot.findFirst({ where: { id, userId }, select: { completedAt: true } });
  return slot ? slot.completedAt ? "completed" : "cancelled" : "missing";
}
