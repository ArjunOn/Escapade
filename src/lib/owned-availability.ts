import type { PrismaClient } from "@prisma/client";
import { localSlotInstants } from "./planner-timezone.ts";

type Window = { dayOfWeek: number; startHour: number; endHour: number };
type Availability = { timeZone: string; windows: Window[] };

export function parseAvailability(value: unknown): Availability | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { timeZone, windows } = value as Record<string, unknown>;
  if (typeof timeZone !== "string" || !/^[A-Za-z][A-Za-z0-9_+/\-]{0,79}$/.test(timeZone) ||
      !Array.isArray(windows) || windows.length > 42) return null;
  try {
    const zone = new Intl.DateTimeFormat("en", { timeZone }).resolvedOptions().timeZone;
    const checked: Window[] = [];
    for (const item of windows) {
      if (!item || typeof item !== "object") return null;
      const { dayOfWeek, startHour, endHour } = item;
      if (!Number.isInteger(dayOfWeek) || dayOfWeek < 0 || dayOfWeek > 6 ||
          !Number.isInteger(startHour) || startHour < 0 ||
          !Number.isInteger(endHour) || endHour > 24 || endHour <= startHour) return null;
      if (checked.some(row => row.dayOfWeek === dayOfWeek && row.startHour < endHour && startHour < row.endHour)) return null;
      checked.push({ dayOfWeek, startHour, endHour });
    }
    return { timeZone: zone, windows: checked.sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startHour - b.startHour) };
  } catch { return null; }
}

export async function readAvailabilityState(db: Pick<PrismaClient, "user">, userId: string) {
  const row = await db.user.findUnique({
    where: { id: userId },
    select: { availabilityTimeZone: true, availabilityRevision: true, availability: {
      select: { dayOfWeek: true, startHour: true, endHour: true },
      orderBy: [{ dayOfWeek: "asc" }, { startHour: "asc" }],
    } },
  });
  return {
    availability: row?.availabilityTimeZone ? { timeZone: row.availabilityTimeZone, windows: row.availability } : null,
    revision: row?.availabilityRevision ?? 0,
  };
}

export async function readAvailability(db: Pick<PrismaClient, "user">, userId: string) {
  return (await readAvailabilityState(db, userId)).availability;
}

// Approval and replacement lock the same account row.
export async function lockAvailability(tx: Pick<PrismaClient, "$queryRaw">, userId: string) {
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR NO KEY UPDATE`;
}

export function replaceAvailability(
  db: Pick<PrismaClient, "$transaction">, userId: string, input: Availability, expectedRevision?: number,
) {
  return db.$transaction(async tx => {
    await lockAvailability(tx, userId);
    if (expectedRevision !== undefined) {
      const { availabilityRevision } = await tx.user.findUniqueOrThrow({
        where: { id: userId }, select: { availabilityRevision: true },
      });
      if (availabilityRevision !== expectedRevision) return null;
    }
    const saved = await tx.user.update({
      where: { id: userId }, select: { availabilityRevision: true },
      data: { availabilityTimeZone: input.timeZone, availabilityRevision: { increment: 1 } },
    });
    await tx.userAvailability.deleteMany({ where: { userId } });
    if (input.windows.length) {
      await tx.userAvailability.createMany({ data: input.windows.map(window => ({ ...window, userId })) });
    }
    return saved.availabilityRevision;
  }, { isolationLevel: "ReadCommitted" });
}

function availabilityDay(instant: Date, timeZone: string) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone, calendar: "iso8601", numberingSystem: "latn", year: "numeric", month: "2-digit", day: "2-digit",
  });
  const parts = Object.fromEntries(formatter.formatToParts(instant).map(part => [part.type, part.value]));
  return new Date(parts.year.padStart(4, "0") + "-" + parts.month + "-" + parts.day);
}

function availabilityOnDay(calendar: Date, { timeZone, windows }: Availability) {
  const day = calendar.toISOString().slice(0, 10);
  const nextDay = new Date(calendar.getTime() + 86_400_000).toISOString().slice(0, 10);
  const hour = (value: number) => String(value).padStart(2, "0") + ":00";
  // Adjacent windows form a single continuous window.
  const merged: Window[] = [];
  const relevant = windows.filter(window => window.dayOfWeek === calendar.getUTCDay()).sort((a, b) => a.startHour - b.startHour);
  for (const window of relevant) {
    const previous = merged[merged.length - 1];
    if (previous && previous.endHour === window.startHour) previous.endHour = window.endHour;
    else merged.push({ ...window });
  }

  return merged.flatMap(window => {
    const opens = localSlotInstants(day, hour(window.startHour), timeZone);
    const closes = window.endHour === 24 ? localSlotInstants(nextDay, "00:00", timeZone)
      : localSlotInstants(day, hour(window.endHour), timeZone);
    // Skipped boundaries are unavailable. Repeated hours use the conservative interior.
    const startsAt = opens.at(-1);
    const endsAt = closes[0];
    return startsAt && endsAt && startsAt < endsAt ? [{ startsAt, endsAt }] : [];
  });
}

export function availabilityIntervals(from: Date, to: Date, availability: Availability | null) {
  if (!availability?.windows.length) return null;
  const first = availabilityDay(from, availability.timeZone);
  const last = availabilityDay(to, availability.timeZone);
  const intervals: ReturnType<typeof availabilityOnDay> = [];
  for (let day = +first; day <= +last; day += 86_400_000) {
    intervals.push(...availabilityOnDay(new Date(day), availability));
  }
  return intervals;
}

export function fitsOwnedAvailability(
  start: string | Date,
  end: string | Date | null | undefined,
  availability: Availability | null,
) {
  if (!availability?.windows.length) return true;
  if (!end) return false;
  const from = new Date(start);
  const to = new Date(end);
  if (!Number.isFinite(+from) || !Number.isFinite(+to) || from >= to) return false;

  return availabilityOnDay(availabilityDay(from, availability.timeZone), availability).some(window =>
    +from >= Date.parse(window.startsAt) && +to <= Date.parse(window.endsAt));
}
