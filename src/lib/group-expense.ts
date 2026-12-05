import type { PrismaClient } from "@prisma/client";
import { splitExpenseEqually } from "./expense-split.ts";
import { hasPlanningGroupPermission, lockEligibleGroupAccounts, lockPlanningGroup } from "./planning-group.ts";

export async function saveGroupExpenseAllocation(
  db: Pick<PrismaClient, "$transaction">, groupId: string, actorId: string, expenseId: string, participantIds: readonly string[], operationId: string,
) {
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(operationId)) return { outcome: "conflict" } as const;
  const participants = [...new Set(participantIds)].sort();
  if (participants.length !== participantIds.length || participants.length < 2 ||
      participants.length > 100 || !participants.includes(actorId)) return { outcome: "invalid_participants" } as const;
  return db.$transaction(async tx => {
    const [group] = await lockPlanningGroup(tx, groupId);
    if (!group || !await hasPlanningGroupPermission(tx, groupId, actorId, "edit")) return { outcome: "denied" } as const;
    const expense = await tx.budgetExpense.findFirst({
      where: { id: expenseId, period: { userId: actorId } }, select: { amountMinor: true },
    });
    if (!expense) return { outcome: "denied" } as const;

    const members = participants.filter(id => id !== group.ownerId);
    const active = await tx.planningGroupMember.count({
      where: { groupId, userId: { in: members }, state: "ACTIVE", user: { authUserId: { not: null } } },
    });
    if (active !== members.length || !await lockEligibleGroupAccounts(tx, participants)) {
      return { outcome: "invalid_participants" } as const;
    }
    const split = splitExpenseEqually(expense.amountMinor.toString(), participants.length);
    if (!split) return { outcome: "invalid_amount" } as const;

    const key = { groupId, sourceExpenseId: expenseId };
    const existing = await tx.groupExpenseAllocation.findUnique({
      where: { groupId_sourceExpenseId: key },
      select: { id: true, shares: { select: { userId: true }, orderBy: { userId: "asc" } } },
    });
    const operation = { ...key, operationId };
    const previous = await tx.groupExpenseOperation.findUnique({
      where: { groupId_sourceExpenseId_operationId: operation },
      select: { allocationId: true },
    });
    if (previous && previous.allocationId !== existing?.id) return { outcome: "conflict" } as const;
    if (existing) {
      const prior = new Set(existing.shares.map(share => share.userId));
      if (prior.size === participants.length && participants.every(id => prior.has(id))) {
        if (!previous) await tx.groupExpenseOperation.create({ data: { ...operation, allocationId: existing.id } });
        return { outcome: "saved", id: existing.id, created: false } as const;
      }
      return { outcome: "conflict" } as const;
    }
    const allocation = await tx.groupExpenseAllocation.create({
      data: { ...key, participantCount: participants.length, shares: { create: participants.map((userId, index) => ({
        userId, amountMinor: BigInt(index < split.extraCount ? split.extraMinor : split.baseMinor),
      })) } },
      select: { id: true },
    });
    await tx.groupExpenseOperation.create({ data: { ...operation, allocationId: allocation.id } });
    return { outcome: "saved", id: allocation.id, created: true } as const;
  });
}

export async function readGroupExpenseShare(
  db: Pick<PrismaClient, "$transaction">, groupId: string, actorId: string, allocationId: string,
) {
  return db.$transaction(async tx => {
    if (!(await lockPlanningGroup(tx, groupId)).length ||
        !await hasPlanningGroupPermission(tx, groupId, actorId, "read")) return null;
    const row = await tx.groupExpenseAllocation.findFirst({
      where: { id: allocationId, groupId },
      select: {
        participantCount: true,
        _count: { select: { shares: { where: { user: { privatePlanningGroupAllowed: true, adultEligibilityVerified: true, authUserId: { not: null } } } } } },
        shares: { where: { userId: actorId }, select: { amountMinor: true } },
        sourceExpense: { select: { period: { select: { currency: true } } } },
      },
    });
    const share = row?.shares[0];
    if (!row || !share || row._count.shares !== row.participantCount) return null;
    return { id: allocationId, currency: row.sourceExpense.period.currency, amountMinor: share.amountMinor.toString() };
  });
}

export async function listGroupExpenseShares(
  db: Pick<PrismaClient, "$transaction">, groupId: string, actorId: string, after?: string,
) {
  return db.$transaction(async tx => {
    if (!(await lockPlanningGroup(tx, groupId)).length ||
        !await hasPlanningGroupPermission(tx, groupId, actorId, "read")) return null;
    const limit = 50;
    const rows = await tx.groupExpenseAllocation.findMany({
      where: {
        groupId, ...(after && { id: { gt: after } }),
        shares: {
          some: { userId: actorId },
          every: { user: { privatePlanningGroupAllowed: true, adultEligibilityVerified: true, authUserId: { not: null } } },
        },
      },
      take: limit + 1,
      orderBy: { id: "asc" },
      select: {
        id: true, participantCount: true,
        _count: { select: { shares: true } },
        shares: { where: { userId: actorId }, select: { amountMinor: true } },
        sourceExpense: { select: { period: { select: { currency: true, userId: true } } } },
      },
    });
    const shares = rows.slice(0, limit).flatMap(row => {
      const share = row.shares[0];
      return !share || row._count.shares !== row.participantCount ? [] : [{
        id: row.id, currency: row.sourceExpense.period.currency, amountMinor: share.amountMinor.toString(),
        canWithdraw: row.sourceExpense.period.userId === actorId,
      }];
    });
    return { shares, nextCursor: rows.length > limit ? rows[limit - 1].id : null };
  });
}

export async function withdrawOwnedGroupExpenseAllocation(
  db: Pick<PrismaClient, "$transaction">, groupId: string, actorId: string, allocationId: string,
) {
  return db.$transaction(async tx => {
    if (!(await lockPlanningGroup(tx, groupId)).length) return false;
    const result = await tx.groupExpenseAllocation.deleteMany({
      where: { id: allocationId, groupId, sourceExpense: {
        period: { userId: actorId, user: { authUserId: { not: null } } },
      } },
    });
    return result.count === 1;
  });
}
