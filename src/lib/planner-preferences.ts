import type { PrismaClient } from "@prisma/client";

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
  const { interests, vibes } = input as Record<string, unknown>;
  const cleanInterests = tags(interests);
  const cleanVibes = tags(vibes);
  return cleanInterests && cleanVibes ? { interests: cleanInterests, vibes: cleanVibes } : null;
}

export function readPlannerPreferences(db: Pick<PrismaClient, "plannerPreference">, userId: string) {
  return db.plannerPreference.findUnique({ where: { userId }, select: { interests: true, vibes: true } });
}

export function savePlannerPreferences(
  db: Pick<PrismaClient, "plannerPreference">,
  userId: string,
  preferences: NonNullable<ReturnType<typeof parsePlannerPreferences>>,
) {
  return db.plannerPreference.upsert({
    where: { userId }, create: { userId, ...preferences }, update: preferences,
    select: { interests: true, vibes: true },
  });
}
