import { randomUUID } from "node:crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import { getBudgetSummary } from "./budget-period.ts";
import { lockOwnedBudget } from "./budget-lock.ts";
import { fitsOwnedAvailability, lockAvailability, readAvailability } from "./owned-availability.ts";
import { selectItinerary } from "./deterministic-itinerary.ts";
import { eventSourceStatus } from "./event-source.ts";
import { readPlannerTravelStops } from "./planner-occupancy.ts";
import { readTravelMode } from "./planner-preferences.ts";

type ApprovedItem = { eventId: string; title: string; startsAt: string; endsAt: string; amountMinor: string };

function key(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(value);
}

export function parseItineraryApproval(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { budgetId, operationId, items } = value as Record<string, unknown>;
  if (!key(budgetId) || typeof operationId !== "string" ||
      !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(operationId) ||
      !Array.isArray(items) || !items.length || items.length > 6) return null;
  const checked: ApprovedItem[] = [];
  for (const item of items) {
    if (!item || typeof item !== "object" || !key(item.eventId) ||
        typeof item.title !== "string" || !item.title.trim() || item.title.length > 160 ||
        typeof item.startsAt !== "string" || typeof item.endsAt !== "string" ||
        typeof item.amountMinor !== "string" || !/^(?:0|[1-9]\d{0,18})$/.test(item.amountMinor)) return null;
    checked.push({ eventId: item.eventId, title: item.title, startsAt: item.startsAt,
      endsAt: item.endsAt, amountMinor: item.amountMinor });
  }
  if (new Set(checked.map(item => item.eventId)).size !== checked.length) return null;
  checked.sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.eventId.localeCompare(b.eventId));
  return { budgetId, operationId: operationId.toLowerCase(), items: checked };
}

export async function issueItineraryDraft(
  db: Pick<PrismaClient, "$transaction">, userId: string, budgetId: string, items: ApprovedItem[], now: Date,
) {
  return db.$transaction(async tx => {
    const budget = await lockOwnedBudget(tx, userId, budgetId);
    if (budget?.currency !== "USD") return null;
    await tx.itineraryDraft.deleteMany({ where: { userId, expiresAt: { lte: now } } });
    if (await tx.itineraryDraft.count({ where: { userId, budgetId } }) >= 24) return null;
    return tx.itineraryDraft.create({
      data: { userId, budgetId, items, expiresAt: new Date(now.getTime() + 15 * 60_000) },
      select: { id: true },
    });
  });
}

function sameItem(first: ApprovedItem, second: ApprovedItem) {
  return first.eventId === second.eventId && first.title === second.title && first.startsAt === second.startsAt &&
    first.endsAt === second.endsAt && first.amountMinor === second.amountMinor;
}

export async function applyItinerary(
  db: Pick<PrismaClient, "$transaction">,
  userId: string,
  input: NonNullable<ReturnType<typeof parseItineraryApproval>>,
  now: Date,
) {
  try {
    return await db.$transaction(async tx => {
      const { budgetId, operationId, items } = input;
      const budget = await lockOwnedBudget(tx, userId, budgetId);
      if (!budget || budget.currency !== "USD") return { outcome: "missing" } as const;
      const operationKeys = items.map((item, index) => "itinerary_" + operationId + "_" + index);
      const existing = await tx.plannerSlot.findMany({
        where: { userId, operationId: { startsWith: "itinerary_" + operationId + "_" } },
        include: { commitments: { where: { periodId: budgetId, cancelledAt: null } } },
      });
      if (existing.length) {
        const matches = existing.length === items.length && items.every((item, index) => {
          const slot = existing.find(row => row.operationId === operationKeys[index]);
          return slot && !slot.cancelledAt && slot.title === item.title &&
            slot.startsAt.toISOString() === item.startsAt && slot.endsAt.toISOString() === item.endsAt &&
            slot.commitments.some(entry => entry.id === "itinerary_" + slot.id + "_" + item.eventId &&
              entry.amountMinor.toString() === item.amountMinor);
        });
        return matches ? { outcome: "saved", created: false } as const : { outcome: "conflict" } as const;
      }

      const draft = await tx.itineraryDraft.findFirst({
        where: { id: operationId, userId, budgetId, expiresAt: { gt: now } }, select: { items: true },
      });
      const original = draft && parseItineraryApproval({ budgetId, operationId, items: draft.items });
      if (!original || !items.every(item => original.items.some(candidate => sameItem(item, candidate)))) {
        return { outcome: "draft_unavailable" } as const;
      }

      await lockAvailability(tx, userId);
      const availability = await readAvailability(tx, userId);
      const summary = await getBudgetSummary(tx, userId, budgetId);
      await tx.$queryRaw`
        SELECT id FROM "ExternalEvent" WHERE id IN (${Prisma.join(items.map(item => item.eventId))})
        ORDER BY id FOR SHARE
      `;
      const catalog = await tx.externalEvent.findMany({
        where: { id: { in: items.map(item => item.eventId) }, status: "active",
          startDateTime: { gte: budget.startsAt }, endDateTime: { lte: budget.endsAt } },
      });
      const travelMode = await readTravelMode(tx, userId);
      const travelStops = await readPlannerTravelStops(tx, userId, new Date(items[0].startsAt), new Date(items.at(-1)!.endsAt), travelMode);
      const fresh = selectItinerary(catalog.filter(event => eventSourceStatus(event.sourceCheckedAt, now).freshness === "recent" &&
        fitsOwnedAvailability(event.startDateTime, event.endDateTime, availability)),
        summary.remainingMinor, [], now, travelStops, travelMode);
      const unchanged = fresh.items.length === items.length && items.every((item, index) => {
        const current = fresh.items[index];
        return current.eventId === item.eventId && current.title === item.title &&
          current.startsAt === item.startsAt && current.endsAt === item.endsAt && current.amountMinor === item.amountMinor;
      });
      if (!unchanged) return { outcome: "stale" } as const;

      for (const [index, item] of items.entries()) {
        const id = randomUUID();
        const start = new Date(item.startsAt);
        const end = new Date(item.endsAt);
        await tx.$executeRaw`
          INSERT INTO "PlannerSlot" (id, "userId", "operationId", title, "startsAt", "endsAt", "timeZone", "catalogEventId")
          VALUES (${id}, ${userId}, ${operationKeys[index]}, ${item.title}, ${start}, ${end}, 'UTC', ${item.eventId})
        `;
        await tx.budgetCommitment.create({ data: {
          id: "itinerary_" + id + "_" + item.eventId,
          periodId: budgetId, plannerSlotId: id, amountMinor: BigInt(item.amountMinor),
        } });
      }
      return { outcome: "saved", created: true } as const;
    }, { isolationLevel: "ReadCommitted" });
  } catch (error) {
    if (error instanceof Error && "meta" in error && error.meta &&
        typeof error.meta === "object" && "code" in error.meta &&
        (error.meta.code === "23P01" || error.meta.code === "23505")) {
      return { outcome: "conflict" } as const;
    }
    throw error;
  }
}
