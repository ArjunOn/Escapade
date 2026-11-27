import type { PrismaClient } from "@prisma/client";
import { readPlannerOccupancy } from "./planner-occupancy.ts";

export const plannerAvailabilityScope = "escapade.planner.availability.read.v1";
const maxWindowMs = 7 * 86_400_000;

// Populated by a trusted caller after resolving both identities and the current grant.
type Authorization = {
  applicationUserId: string;
  consumerId: string;
  grant: {
    applicationUserId: string;
    consumerId: string;
    scope: string;
    from: Date;
    to: Date;
    expiresAt: Date;
    revokedAt: Date | null;
  } | null;
};

export async function readPsAiaPlannerAvailability(
  db: Pick<PrismaClient, "plannerSlot">, authorization: Authorization,
  range: { from: Date; to: Date }, now = new Date(),
) {
  const { applicationUserId, consumerId, grant } = authorization;
  const from = +range.from;
  const to = +range.to;
  if (!applicationUserId || !consumerId || !grant || grant.applicationUserId !== applicationUserId ||
      grant.consumerId !== consumerId || grant.scope !== plannerAvailabilityScope || grant.revokedAt !== null ||
      !(+now < +grant.expiresAt && +grant.from <= from && to <= +grant.to &&
        from < to && to - from <= maxWindowMs)) return null;

  const occupied = await readPlannerOccupancy(db, applicationUserId, range.from, range.to);
  const busy: { startsAt: number; endsAt: number }[] = [];
  for (const slot of occupied) {
    const startsAt = Math.max(from, +slot.startsAt);
    const endsAt = Math.min(to, +slot.endsAt);
    const previous = busy.at(-1);
    if (previous && startsAt <= previous.endsAt) previous.endsAt = Math.max(previous.endsAt, endsAt);
    else busy.push({ startsAt, endsAt });
  }
  return { version: 1 as const, busy: busy.map(({ startsAt, endsAt }) => ({
    startsAt: new Date(startsAt).toISOString(), endsAt: new Date(endsAt).toISOString(),
  })) };
}
