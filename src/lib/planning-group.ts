import { randomUUID } from "node:crypto";
import type { PlanningGroupRole, Prisma, PrismaClient } from "@prisma/client";

type Permission = "read" | "edit" | "manage_members";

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
) {
  return db.$transaction(async tx => {
    const [group] = await lockPlanningGroup(tx, groupId);
    if (group?.ownerId !== ownerId || ownerId === inviteeId) return null;
    const key = { groupId, userId: inviteeId };
    const existing = await tx.planningGroupMember.findUnique({ where: { groupId_userId: key } });
    if (existing?.state === "ACTIVE") return null;
    const invitee = await tx.user.findFirst({ where: { id: inviteeId, authUserId: { not: null } }, select: { id: true } });
    if (!invitee) return null;
    if (existing?.state === "INVITED" && existing.role === role) return existing.invitationId;
    const invitationId = randomUUID();
    await tx.planningGroupMember.upsert({
      where: { groupId_userId: key }, create: { ...key, role, invitationId }, update: { role, invitationId, state: "INVITED" },
    });
    return invitationId;
  });
}

export async function acceptPlanningGroupInvitation(
  db: Pick<PrismaClient, "$transaction">, groupId: string, actorId: string, invitationId: string,
) {
  return db.$transaction(async tx => {
    if (!(await lockPlanningGroup(tx, groupId)).length) return false;
    const result = await tx.planningGroupMember.updateMany({
      where: { groupId, userId: actorId, state: "INVITED", invitationId, user: { authUserId: { not: null } } },
      data: { state: "ACTIVE" },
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
      where: { groupId, userId: memberId }, data: { state: "REVOKED" },
    });
    if (result.count) {
      await tx.groupItineraryItem.deleteMany({ where: { groupId, sourceSlot: { userId: memberId } } });
    }
    return result.count === 1;
  });
}
