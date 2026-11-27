import type { PrismaClient } from "@prisma/client";
import { readPlannerOccupancy } from "./planner-occupancy.ts";

export const plannerAvailabilityScope = "escapade.planner.availability.read.v1";
const maxWindowMs = 7 * 86_400_000;

type Window = { from: Date; to: Date };
function boundedWindow(from: Date, to: Date) {
  return +from < +to && +to - +from <= maxWindowMs;
}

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
  range: Window, now = new Date(),
) {
  const { applicationUserId, consumerId, grant } = authorization;
  const from = +range.from;
  const to = +range.to;
  if (!applicationUserId || !consumerId || !grant || grant.applicationUserId !== applicationUserId ||
      grant.consumerId !== consumerId || grant.scope !== plannerAvailabilityScope || grant.revokedAt !== null ||
      !(+now < +grant.expiresAt && +grant.from <= from && to <= +grant.to &&
        boundedWindow(range.from, range.to))) return null;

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

// Both identifiers originate in the trusted caller, after explicit owner consent.
export async function createPsAiaAvailabilityGrant(
  db: Pick<PrismaClient, "$transaction">, ownerId: string, consumerId: string,
  range: Window, expiresAt: Date, now = new Date(),
) {
  if (!ownerId || !/^[a-z0-9][a-z0-9._-]{0,79}$/.test(consumerId) ||
      !boundedWindow(range.from, range.to) || !boundedWindow(now, expiresAt)) return null;
  return db.$transaction(async tx => {
    const user = await tx.user.findFirst({ where: { id: ownerId, authUserId: { not: null } }, select: { id: true } });
    if (!user) return null;
    return tx.psAiaAvailabilityGrant.create({
      data: { userId: ownerId, consumerId, startsAt: range.from, endsAt: range.to, createdAt: now, expiresAt },
      select: { id: true },
    });
  });
}

export async function revokePsAiaAvailabilityGrant(
  db: Pick<PrismaClient, "psAiaAvailabilityGrant">, ownerId: string, grantId: string, now = new Date(),
) {
  const result = await db.psAiaAvailabilityGrant.updateMany({
    where: { id: grantId, userId: ownerId, revokedAt: null, user: { authUserId: { not: null } } },
    data: { revokedAt: now },
  });
  return result.count === 1;
}

export async function readGrantedPsAiaAvailability(
  db: Pick<PrismaClient, "$transaction">, identities: { applicationUserId: string; consumerId: string },
  grantId: string, range: Window, asOf?: Date,
) {
  return db.$transaction(async tx => {
    const [grant] = await tx.$queryRaw<{
      startsAt: Date; endsAt: Date; expiresAt: Date; revokedAt: Date | null;
    }[]>`
      SELECT g."startsAt", g."endsAt", g."expiresAt", g."revokedAt"
      FROM "PsAiaAvailabilityGrant" g JOIN "User" u ON u.id = g."userId"
      WHERE g.id = ${grantId} AND g."userId" = ${identities.applicationUserId}
        AND g."consumerId" = ${identities.consumerId} AND u."authUserId" IS NOT NULL
      FOR SHARE OF g, u
    `;
    const accessedAt = asOf ?? new Date();
    const result = await readPsAiaPlannerAvailability(tx, {
      ...identities, grant: grant ? {
        ...identities, scope: plannerAvailabilityScope, from: grant.startsAt, to: grant.endsAt,
        expiresAt: grant.expiresAt, revokedAt: grant.revokedAt,
      } : null,
    }, range, accessedAt);
    if (result) await tx.psAiaAvailabilityAccess.create({
      data: { grantId, accessedAt },
      select: { id: true },
    });
    return result;
  });
}

export async function listPsAiaAvailabilityAccess(
  db: Pick<PrismaClient, "psAiaAvailabilityGrant">, ownerId: string, grantId: string,
) {
  const grant = await db.psAiaAvailabilityGrant.findFirst({
    where: { id: grantId, userId: ownerId, user: { authUserId: { not: null } } },
    select: { consumerId: true, accesses: {
      orderBy: [{ accessedAt: "desc" }, { id: "desc" }], take: 25, select: { accessedAt: true },
    } },
  });
  return grant ? { consumerId: grant.consumerId, accessedAt: grant.accesses.map(access => access.accessedAt.toISOString()) } : null;
}

export async function listPsAiaAvailabilityGrants(
  db: Pick<PrismaClient, "psAiaAvailabilityGrant">, ownerId: string, after: string | null,
) {
  const limit = 25;
  const rows = await db.psAiaAvailabilityGrant.findMany({
    where: { userId: ownerId, user: { authUserId: { not: null } }, ...(after && { id: { gt: after } }) },
    orderBy: { id: "asc" }, take: limit + 1,
    select: { id: true, consumerId: true, startsAt: true, endsAt: true, createdAt: true, expiresAt: true, revokedAt: true },
  });
  const grants = rows.slice(0, limit);
  return { grants, next: rows.length > limit ? grants[limit - 1].id : null };
}
