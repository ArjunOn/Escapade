import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { runPlannerMutation, type PlannerReplayCredential } from "./planner-sync-device.ts";
import { lockAvailability } from "./owned-availability.ts";
import { hasTravelGapConflict } from "./deterministic-itinerary.ts";
import { readPlannerTravelStops } from "./planner-occupancy.ts";
import { parseVenueCoordinates } from "./venue-coordinates.ts";
import { readTravelMode } from "./planner-preferences.ts";

function parseInstant(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString() === value ? date : null;
}

export function parsePlannerSlot(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { operationId, title, startsAt, endsAt, timeZone, customActivityId, catalogEventId, lat, lng } = value as Record<string, unknown>;
  if (typeof operationId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(operationId) ||
      typeof title !== "string" || !title.trim() || title.trim().length > 160 ||
      typeof timeZone !== "string" || !/^[A-Za-z][A-Za-z0-9_+/\-]{0,79}$/.test(timeZone)) return null;
  if (customActivityId !== undefined && (typeof customActivityId !== "string" || !/^[A-Za-z0-9_-]{1,120}$/.test(customActivityId))) return null;
  if (catalogEventId !== undefined && (customActivityId !== undefined || typeof catalogEventId !== "string" ||
      !/^[A-Za-z0-9_-]{1,100}$/.test(catalogEventId))) return null;
  const coordinates = parseVenueCoordinates(lat, lng);
  if (!coordinates || (coordinates.lat !== null && (customActivityId || catalogEventId))) return null;
  const start = parseInstant(startsAt);
  const end = parseInstant(endsAt);
  if (!start || !end || start >= end) return null;
  try {
    const canonicalZone = new Intl.DateTimeFormat("en", { timeZone }).resolvedOptions().timeZone;
    return { operationId, title: title.trim(), startsAt: start, endsAt: end, timeZone: canonicalZone,
      ...coordinates,
      customActivityId: typeof customActivityId === "string" ? customActivityId : null,
      catalogEventId: typeof catalogEventId === "string" ? catalogEventId : null };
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
      const { operationId, startsAt, endsAt, timeZone, customActivityId, catalogEventId, lat = null, lng = null } = input;
      let title = input.title;
      let venue = lat !== null && lng !== null ? { lat, lng } : null;
      if (customActivityId) {
        const activity = await tx.activity.findFirst({
          where: { id: customActivityId, userId, operationId: { not: null } }, select: { title: true, lat: true, lng: true },
        });
        if (!activity) return { outcome: "activity_missing" } as const;
        title = activity.title;
        if (activity.lat !== null && activity.lng !== null) venue = { lat: activity.lat, lng: activity.lng };
      }
      if (catalogEventId || venue) await lockAvailability(tx, userId);
      const existing = catalogEventId || venue ? await tx.plannerSlot.findUnique({
        where: { userId_operationId: { userId, operationId } }, omit: { userId: true, reflection: true },
      }) : null;
      if (catalogEventId && !existing) {
        const [event] = await tx.$queryRaw<{
          title: string; startDateTime: Date; endDateTime: Date | null; lat: number | null; lng: number | null; isVirtual: boolean;
        }[]>`
          SELECT title, "startDateTime", "endDateTime", lat, lng, "isVirtual" FROM "ExternalEvent"
          WHERE id = ${catalogEventId} AND status = 'active' FOR SHARE
        `;
        if (!event) return { outcome: "catalog_missing" } as const;
        if (event.title.trim() !== title || +event.startDateTime !== +startsAt || !event.endDateTime ||
            +event.endDateTime !== +endsAt || startsAt < new Date()) return { outcome: "catalog_changed" } as const;
        if (!event.isVirtual && event.lat !== null && event.lng !== null) venue = { lat: event.lat, lng: event.lng };
      }
      if (venue && !existing) {
        const mode = await readTravelMode(tx, userId);
        if (hasTravelGapConflict({ ...venue, startsAt, endsAt, isVirtual: false },
          await readPlannerTravelStops(tx, userId, startsAt, endsAt, mode), mode)) {
          return { outcome: "travel_conflict" } as const;
        }
      }
      const inserted = existing ? 0 : await tx.$executeRaw`
        INSERT INTO "PlannerSlot" (id, "userId", "operationId", title, "startsAt", "endsAt", "timeZone", "customActivityId", "catalogEventId", lat, lng)
        VALUES (${randomUUID()}, ${userId}, ${operationId}, ${title}, ${startsAt}, ${endsAt}, ${timeZone}, ${customActivityId}, ${catalogEventId}, ${lat}, ${lng})
        ON CONFLICT ("userId", "operationId") DO NOTHING
      `;
      const slot = existing ?? await tx.plannerSlot.findUniqueOrThrow({
        where: { userId_operationId: { userId, operationId } },
        omit: { userId: true, reflection: true },
      });
      if (slot.cancelledAt) return { outcome: "cancelled" } as const;
      if (slot.catalogEventId !== catalogEventId || slot.customActivityId !== customActivityId || slot.title !== title || slot.startsAt.getTime() !== startsAt.getTime() ||
          slot.endsAt.getTime() !== endsAt.getTime() || slot.timeZone !== timeZone || slot.lat !== lat || slot.lng !== lng) {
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

export function parsePlannerSlotEdit(value: unknown) {
  const schedule = parsePlannerSlot(value);
  if (!schedule || !value || typeof value !== "object" ||
      "customActivityId" in value || "catalogEventId" in value || "lat" in value || "lng" in value) return null;
  const expectedRevision = (value as { expectedRevision?: unknown }).expectedRevision;
  if (typeof expectedRevision !== "number" || !Number.isInteger(expectedRevision) ||
      expectedRevision < 0 || expectedRevision >= 2_147_483_647) return null;
  return { ...schedule, expectedRevision };
}

export async function revisePlannerSlot(
  db: Pick<PrismaClient, "$transaction">, userId: string, id: string,
  input: NonNullable<ReturnType<typeof parsePlannerSlotEdit>>, credential?: PlannerReplayCredential,
) {
  try {
    const result = await runPlannerMutation(db, userId, credential, async tx => {
      await lockAvailability(tx, userId);
      const [locked] = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "PlannerSlot" WHERE id = ${id} AND "userId" = ${userId} FOR UPDATE
      `;
      if (!locked) return { outcome: "missing" } as const;
      const slot = await tx.plannerSlot.findUniqueOrThrow({ where: { id }, omit: { userId: true, reflection: true } });
      if (slot.cancelledAt || slot.completedAt) return { outcome: "closed" } as const;
      const { title, startsAt, endsAt, timeZone, operationId, expectedRevision } = input;
      if (slot.lastEditId === operationId) {
        return slot.revision === expectedRevision + 1 && slot.title === title && +slot.startsAt === +startsAt &&
          +slot.endsAt === +endsAt && slot.timeZone === timeZone
          ? { outcome: "saved", slot } as const : { outcome: "stale" } as const;
      }
      if (slot.revision !== expectedRevision) return { outcome: "stale" } as const;
      if (slot.customActivityId && slot.title !== title) return { outcome: "linked_title" } as const;
      const outside = await tx.budgetCommitment.findFirst({
        where: { plannerSlotId: id, cancelledAt: null,
          period: { OR: [{ startsAt: { gt: startsAt } }, { endsAt: { lt: endsAt } }] } },
        select: { id: true },
      });
      if (outside) return { outcome: "outside_budget" } as const;
      const mode = await readTravelMode(tx, userId);
      const stops = await readPlannerTravelStops(tx, userId, startsAt, endsAt, mode, id);
      const current = stops.find(stop => stop.slotId === id);
      if (current && hasTravelGapConflict({ ...current, startsAt, endsAt }, stops.filter(stop => stop.slotId !== id), mode)) {
        return { outcome: "travel_conflict" } as const;
      }
      await tx.$executeRaw`
        UPDATE "PlannerSlot" SET title = ${title}, "startsAt" = ${startsAt}, "endsAt" = ${endsAt},
          "timeZone" = ${timeZone}, revision = revision + 1, "lastEditId" = ${operationId}
        WHERE id = ${id} AND "userId" = ${userId}
      `;
      const edited = await tx.plannerSlot.findUniqueOrThrow({ where: { id }, omit: { userId: true, reflection: true } });
      return { outcome: "saved", slot: edited } as const;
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

export async function cancelPlannerSlot(db: Pick<PrismaClient, "plannerSlot">, userId: string, id: string, expectedRevision?: number) {
  const cancelled = await db.plannerSlot.updateMany({
    where: { id, userId, cancelledAt: null, completedAt: null, revision: expectedRevision }, data: { cancelledAt: new Date() },
  });
  if (cancelled.count) return "cancelled";
  const slot = await db.plannerSlot.findFirst({ where: { id, userId }, select: { completedAt: true, cancelledAt: true } });
  if (!slot) return "missing";
  if (slot.completedAt) return "completed";
  return slot.cancelledAt ? "cancelled" : "stale";
}
