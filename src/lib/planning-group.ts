import { createHash, randomUUID } from "node:crypto";
import { Prisma, type PlanningGroupRole, type PrismaClient } from "@prisma/client";

type Permission = "read" | "edit" | "manage_members" | "report";
const invitationLifetimeMs = 7 * 86_400_000;

export async function lockEligibleGroupAccounts(db: Pick<PrismaClient, "$queryRaw">, ids: readonly string[]) {
  const accounts = [...new Set(ids)];
  const rows = await db.$queryRaw<{ id: string }[]>`
    SELECT id FROM "User"
    WHERE id IN (${Prisma.join(accounts)}) AND "authUserId" IS NOT NULL AND "privatePlanningGroupAllowed" AND "adultEligibilityVerified"
    ORDER BY id FOR SHARE
  `;
  return rows.length === accounts.length;
}

export async function createPrivatePlanningGroup(
  db: Pick<PrismaClient, "$transaction">, ownerId: string, operationId: string, name: string,
) {
  const title = name.trim();
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(operationId) || !title || title.length > 80 ||
      /[\u0000-\u001f\u007f]/.test(title)) return null;
  const id = createHash("sha256").update(JSON.stringify([ownerId, operationId])).digest("hex");
  return db.$transaction(async tx => {
    if (!await lockEligibleGroupAccounts(tx, [ownerId])) return null;
    await tx.planningGroup.createMany({ data: { id, ownerId, name: title }, skipDuplicates: true });
    const group = await tx.planningGroup.findUniqueOrThrow({
      where: { id },
      select: { id: true, ownerId: true, name: true },
    });
    return group.ownerId === ownerId && group.name === title ? group : null;
  });
}

export async function listPrivatePlanningGroups(
  db: Pick<PrismaClient, "$transaction">, actorId: string, after?: string, asOf = new Date(),
) {
  const eligible = { authUserId: { not: null }, privatePlanningGroupAllowed: true, adultEligibilityVerified: true } as const;
  const membership = {
    userId: actorId,
    user: eligible,
    OR: [
      { state: "ACTIVE" as const },
      { state: "INVITED" as const, invitationExpiresAt: { gt: asOf } },
    ],
  };
  const limit = 50;
  const rows = await db.$transaction(tx => tx.planningGroup.findMany({
    where: {
      ...(after && { id: { gt: after } }),
      owner: eligible,
      OR: [{ ownerId: actorId }, { members: { some: membership } }],
    },
    orderBy: { id: "asc" },
    take: limit + 1,
    select: {
      id: true, name: true, ownerId: true, suspendedAt: true,
      members: { where: membership, select: { state: true, role: true, invitationId: true, invitationExpiresAt: true } },
    },
  }), { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  const groups = rows.slice(0, limit).map(({ id, name, ownerId, members, suspendedAt }) => {
    const summary = { id, name, ...(suspendedAt && { suspended: true as const }) };
    if (ownerId === actorId) return { ...summary, role: "OWNER" as const };
    const member = members[0];
    if (!member) return null;
    if (member.state === "ACTIVE") return { ...summary, role: member.role };
    return { ...summary, role: member.role, invitation: { id: member.invitationId, expiresAt: member.invitationExpiresAt } };
  }).filter(group => group !== null);
  return { groups, nextCursor: rows.length > limit ? rows[limit - 1].id : null };
}

export async function hasPlanningGroupPermission(
  db: Pick<PrismaClient, "planningGroup" | "$queryRaw">, groupId: string, actorId: string, permission: Permission,
) {
  const group = await db.planningGroup.findFirst({
    where: {
      id: groupId,
      ...(permission !== "report" && { suspendedAt: null }),
      OR: [
        { ownerId: actorId },
        ...(permission === "manage_members" ? [] : [{
          members: { some: {
            userId: actorId, state: "ACTIVE" as const,
            ...(permission === "edit" && { role: "EDITOR" as const }),
          } },
        }]),
      ],
    },
    select: { ownerId: true },
  });
  return group !== null && await lockEligibleGroupAccounts(db, [actorId, group.ownerId]);
}

export function lockPlanningGroup(tx: Prisma.TransactionClient, groupId: string) {
  return tx.$queryRaw<{ ownerId: string; suspendedAt: Date | null }[]>`SELECT "ownerId", "suspendedAt" FROM "PlanningGroup" WHERE id = ${groupId} FOR UPDATE`;
}

export async function invitePlanningGroupMember(
  db: Pick<PrismaClient, "$transaction">, groupId: string, ownerId: string, inviteeId: string, role: PlanningGroupRole,
  asOf?: Date,
) {
  return db.$transaction(async tx => {
    const [group] = await lockPlanningGroup(tx, groupId);
    if (group?.ownerId !== ownerId || group.suspendedAt || ownerId === inviteeId ||
        !await lockEligibleGroupAccounts(tx, [ownerId, inviteeId])) return null;
    const key = { groupId, userId: inviteeId };
    const existing = await tx.planningGroupMember.findUnique({ where: { groupId_userId: key } });
    if (existing?.state === "ACTIVE") return null;
    const now = asOf ?? new Date();
    if (existing?.state === "INVITED" && existing.role === role && existing.invitationExpiresAt &&
        existing.invitationExpiresAt > now) return existing.invitationId;
    const invitationId = randomUUID();
    const invitationExpiresAt = new Date(now.getTime() + invitationLifetimeMs);
    await tx.planningGroupMember.upsert({
      where: { groupId_userId: key }, create: { ...key, role, invitationId, invitationExpiresAt },
      update: { role, invitationId, invitationExpiresAt, state: "INVITED" },
    });
    return invitationId;
  });
}

export async function acceptPlanningGroupInvitation(
  db: Pick<PrismaClient, "$transaction">, groupId: string, actorId: string, invitationId: string,
  asOf?: Date,
) {
  return db.$transaction(async tx => {
    const [group] = await lockPlanningGroup(tx, groupId);
    if (!group || group.suspendedAt || !await lockEligibleGroupAccounts(tx, [group.ownerId, actorId])) return false;
    const result = await tx.planningGroupMember.updateMany({
      where: { groupId, userId: actorId, state: "INVITED", invitationId,
        invitationExpiresAt: { gt: asOf ?? new Date() }, user: { authUserId: { not: null } } },
      data: { state: "ACTIVE", invitationExpiresAt: null },
    });
    return result.count === 1;
  });
}

export async function revokePlanningGroupMember(
  db: Pick<PrismaClient, "$transaction">, groupId: string, ownerId: string, memberId: string,
) {
  return db.$transaction(async tx => {
    const [group] = await lockPlanningGroup(tx, groupId);
    if (group?.ownerId !== ownerId) return false;
    return retractPlanningGroupMember(tx, groupId, memberId);
  });
}

export async function leavePlanningGroup(
  db: Pick<PrismaClient, "$transaction">, groupId: string, actorId: string,
) {
  return db.$transaction(async tx => {
    const [group] = await lockPlanningGroup(tx, groupId);
    if (!group || group.ownerId === actorId ||
        !await tx.user.findFirst({ where: { id: actorId, authUserId: { not: null } }, select: { id: true } })) {
      return false;
    }
    return retractPlanningGroupMember(tx, groupId, actorId);
  });
}

async function retractPlanningGroupMember(tx: Prisma.TransactionClient, groupId: string, memberId: string) {
  const result = await tx.planningGroupMember.updateMany({
    where: { groupId, userId: memberId }, data: { state: "REVOKED", invitationExpiresAt: null },
  });
  if (result.count) {
    await tx.groupItineraryItem.deleteMany({ where: { groupId, sourceSlot: { userId: memberId } } });
    await tx.groupExpenseAllocation.deleteMany({ where: { groupId, shares: { some: { userId: memberId } } } });
    await tx.planningGroupMessage.updateMany({
      where: { groupId, authorId: memberId, withdrawnAt: null },
      data: { body: "", withdrawnAt: new Date() },
    });
  }
  return result.count === 1;
}
