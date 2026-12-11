import type { PrismaClient } from "@prisma/client";
import { readPlannerOccupancy } from "./planner-occupancy.ts";

export const plannerAvailabilityScope = "escapade.planner.availability.read.v1";
const maxWindowMs = 7 * 86_400_000;
const consumerIdentifier = /^[a-z0-9][a-z0-9._-]{0,79}$/;

export function configuredAvailabilityConsumers(value: string | undefined) {
  const names = value?.trim() ? value.split(",").map(name => name.trim()) : [];
  return names.every(name => consumerIdentifier.test(name)) ? [...new Set(names)] : [];
}

export const availabilityGrantId = /^[a-zA-Z0-9_-]{1,120}$/;

export function parseAvailabilityUtc(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return null;
  const date = new Date(value);
  return Number.isFinite(+date) && date.toISOString() === value ? date : null;
}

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
  if (!ownerId || !consumerIdentifier.test(consumerId) ||
      !boundedWindow(range.from, range.to) || !boundedWindow(now, expiresAt)) return null;
  return db.$transaction(async tx => {
    const [user] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "User" WHERE id = ${ownerId} AND "authUserId" IS NOT NULL FOR NO KEY UPDATE
    `;
    if (!user) return null;
    const data = { userId: ownerId, consumerId, startsAt: range.from, endsAt: range.to, expiresAt };
    const existing = await tx.psAiaAvailabilityGrant.findFirst({
      where: data, orderBy: { createdAt: "desc" }, select: { id: true, revokedAt: true },
    });
    if (existing) return existing.revokedAt ? null : { id: existing.id };
    return tx.psAiaAvailabilityGrant.create({
      data: { ...data, createdAt: now },
      select: { id: true },
    });
  });
}

export async function revokePsAiaAvailabilityGrant(
  db: Pick<PrismaClient, "psAiaAvailabilityGrant">, ownerId: string, grantId: string, now = new Date(),
) {
  const owned = { id: grantId, userId: ownerId, user: { authUserId: { not: null } } };
  const result = await db.psAiaAvailabilityGrant.updateMany({
    where: { ...owned, revokedAt: null },
    data: { revokedAt: now },
  });
  if (result.count === 1) return true;
  return Boolean(await db.psAiaAvailabilityGrant.findFirst({
    where: { ...owned, revokedAt: { not: null } }, select: { id: true },
  }));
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
  db: Pick<PrismaClient, "psAiaAvailabilityGrant" | "psAiaAvailabilityAccess">,
  ownerId: string, grantId: string, after?: string,
) {
  const ownerScope = { id: grantId, userId: ownerId, user: { authUserId: { not: null } } };
  const anchor = after ? await db.psAiaAvailabilityAccess.findFirst({
    where: { id: after, grant: ownerScope }, select: { accessedAt: true },
  }) : null;
  if (after && !anchor) return null;
  const limit = 25;
  const grant = await db.psAiaAvailabilityGrant.findFirst({
    where: ownerScope,
    select: { consumerId: true, accesses: {
      where: anchor && after ? { OR: [
        { accessedAt: { lt: anchor.accessedAt } }, { accessedAt: anchor.accessedAt, id: { lt: after } },
      ] } : undefined,
      orderBy: [{ accessedAt: "desc" }, { id: "desc" }], take: limit + 1, select: { id: true, accessedAt: true },
    } },
  });
  if (!grant) return null;
  return { consumerId: grant.consumerId, accessedAt: grant.accesses.slice(0, limit).map(access => access.accessedAt.toISOString()),
    ...(grant.accesses.length > limit && { next: grant.accesses[limit - 1].id }) };
}

export async function readConsumerPsAiaAvailability(
  db: Pick<PrismaClient, "$transaction" | "psAiaAvailabilityGrant">, consumerId: string, grantId: string, range: Window,
) {
  const grant = await db.psAiaAvailabilityGrant.findFirst({
    where: { id: grantId, consumerId, revokedAt: null, user: { authUserId: { not: null } } },
    select: { userId: true },
  });
  return grant ? readGrantedPsAiaAvailability(db, { applicationUserId: grant.userId, consumerId }, grantId, range) : null;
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
