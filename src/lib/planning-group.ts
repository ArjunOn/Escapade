import { randomUUID } from "node:crypto";
import type { PlanningGroupRole, Prisma, PrismaClient } from "@prisma/client";

type Permission = "read" | "edit" | "manage_members";
const invitationLifetimeMs = 7 * 86_400_000;

export async function hasPlanningGroupPermission(
  db: Pick<PrismaClient, "planningGroup">, groupId: string, actorId: string, permission: Permission,
) {
  const group = await db.planningGroup.findFirst({
    where: {
      id: groupId,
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
    select: { id: true },
  });
  return group !== null;
}

export function lockPlanningGroup(tx: Prisma.TransactionClient, groupId: string) {
  return tx.$queryRaw<{ ownerId: string }[]>`SELECT "ownerId" FROM "PlanningGroup" WHERE id = ${groupId} FOR UPDATE`;
}

export async function invitePlanningGroupMember(
  db: Pick<PrismaClient, "$transaction">, groupId: string, ownerId: string, inviteeId: string, role: PlanningGroupRole,
  asOf?: Date,
) {
  return db.$transaction(async tx => {
    const [group] = await lockPlanningGroup(tx, groupId);
    if (group?.ownerId !== ownerId || ownerId === inviteeId) return null;
    const key = { groupId, userId: inviteeId };
    const existing = await tx.planningGroupMember.findUnique({ where: { groupId_userId: key } });
    if (existing?.state === "ACTIVE") return null;
    const invitee = await tx.user.findFirst({ where: { id: inviteeId, authUserId: { not: null } }, select: { id: true } });
    if (!invitee) return null;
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
    if (!(await lockPlanningGroup(tx, groupId)).length) return false;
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
    const result = await tx.planningGroupMember.updateMany({
      where: { groupId, userId: memberId }, data: { state: "REVOKED", invitationExpiresAt: null },
    });
    if (result.count) {
      await tx.groupItineraryItem.deleteMany({ where: { groupId, sourceSlot: { userId: memberId } } });
      await tx.groupExpenseAllocation.deleteMany({ where: { groupId, shares: { some: { userId: memberId } } } });
    }
    return result.count === 1;
  });
}
