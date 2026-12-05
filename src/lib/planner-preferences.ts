import type { PrismaClient } from "@prisma/client";
import { lockAvailability } from "./owned-availability.ts";
import { defaultTravelMode, isTravelMode } from "./planner-travel-mode.ts";

const preferenceFields = { interests: true, vibes: true, travelMode: true } as const;

function tags(value: unknown) {
  if (!Array.isArray(value) || value.length > 24) return null;
  const unique = new Map<string, string>();
  for (const item of value) {
    if (typeof item !== "string") return null;
    const cleaned = item.trim();
    if (!cleaned || cleaned.length > 48 || /[\u0000-\u001f\u007f]/.test(cleaned)) return null;
    const key = cleaned.toLowerCase();
    if (!unique.has(key)) unique.set(key, cleaned);
  }
  return [...unique.values()];
}

export function parsePlannerPreferences(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const { interests, vibes, travelMode } = input as Record<string, unknown>;
  const cleanInterests = tags(interests);
  const cleanVibes = tags(vibes);
  if (!cleanInterests || !cleanVibes || (travelMode !== undefined && !isTravelMode(travelMode))) return null;
  return { interests: cleanInterests, vibes: cleanVibes, ...(isTravelMode(travelMode) && { travelMode }) };
}

export function readPlannerPreferences(db: Pick<PrismaClient, "plannerPreference">, userId: string) {
  return db.plannerPreference.findUnique({ where: { userId }, select: preferenceFields });
}

export async function readTravelMode(db: Pick<PrismaClient, "plannerPreference">, userId: string) {
  const row = await db.plannerPreference.findUnique({ where: { userId }, select: { travelMode: true } });
  return row?.travelMode ?? defaultTravelMode;
}

export function savePlannerPreferences(
  db: Pick<PrismaClient, "$transaction">,
  userId: string,
  preferences: NonNullable<ReturnType<typeof parsePlannerPreferences>>,
) {
  return db.$transaction(async tx => {
    await lockAvailability(tx, userId);
    return tx.plannerPreference.upsert({
      where: { userId }, create: { userId, ...preferences }, update: preferences, select: preferenceFields,
    });
  });
}
