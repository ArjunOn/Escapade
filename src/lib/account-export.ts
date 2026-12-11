import type { Prisma, PrismaClient } from "@prisma/client";

import { parseItineraryApproval } from "./itinerary-approval.ts";
import { merchantApplicationFields } from "./merchant-application.ts";
import { merchantDraftFields } from "./merchant-listing-draft.ts";

const limit = 1000;
export function parseAccountExportPart(value: string | null) {
  if (value === null) return undefined;
  if (!/^[1-9]\d{0,6}$/.test(value) || Number(value) > 2_147_484) return null;
  return Number(value);
}

export async function readAccountExport(db: Pick<PrismaClient, "$transaction">, userId: string, part?: number) {
  const batch = { take: limit + 1, skip: ((part ?? 1) - 1) * limit };
  const page = { ...batch, orderBy: { id: "asc" } } as const;
  return db.$transaction(async tx => {
    const owned = { userId };
    const ledger = { period: owned };
    const profile = await tx.user.findFirst({
      where: { id: userId, authUserId: { not: null } },
      select: { name: true, email: true, createdAt: true, city: true, lat: true, lng: true, radiusMi: true,
        availabilityTimeZone: true, plannerMemoryAllowed: true, plannerPreference: { select: { interests: true, vibes: true, travelMode: true } },
        merchantApplication: { select: merchantApplicationFields } },
    });
    if (!profile) return { outcome: "missing" } as const;
    const eligible = { privatePlanningGroupAllowed: true, adultEligibilityVerified: true, authUserId: { not: null } } as const;
    const readableGroup: Prisma.PlanningGroupWhereInput = {
      owner: eligible,
      suspendedAt: null,
      OR: [{ ownerId: userId }, { members: { some: { ...owned, state: "ACTIVE", user: eligible } } }],
    };
    const [availability, activities, slots, goals, budgets, commitments, expenses, memory, savedEvents,
      devices, grants, grantAccesses, deletionRequests, weekends, plannedActivities, budgetHistory,
      ownedGroups, memberships, publications, shares, drafts, reservations, groupReports, groupMessages, merchantListingDrafts] = await Promise.all([
      tx.userAvailability.findMany({ where: owned, ...page, select: { dayOfWeek: true, startHour: true, endHour: true, label: true } }),
      tx.activity.findMany({ where: owned, ...page, select: { id: true, title: true, description: true, category: true,
        costMinor: true, baseCost: true, lat: true, lng: true, createdAt: true } }),
      tx.plannerSlot.findMany({ where: owned, ...page, select: { id: true, title: true, startsAt: true, endsAt: true, timeZone: true,
        customActivityId: true, catalogEventId: true, lat: true, lng: true, cancelledAt: true, completedAt: true, reflection: true } }),
      tx.goal.findMany({ where: owned, ...page, select: { id: true, title: true, description: true,
        type: true, category: true, targetValue: true, currentValue: true, unit: true, deadline: true,
        status: true, syncedCompletion: true, createdAt: true, updatedAt: true } }),
      tx.budgetPeriod.findMany({ where: owned, ...page, select: { id: true, currency: true, limitMinor: true, startsAt: true, endsAt: true } }),
      tx.budgetCommitment.findMany({ where: ledger, ...page, select: { id: true, periodId: true, amountMinor: true,
        plannerSlotId: true, cancelledAt: true } }),
      tx.budgetExpense.findMany({ where: ledger, ...page, select: { id: true, periodId: true, commitmentId: true,
        amountMinor: true, description: true, category: true, occurredAt: true } }),
      tx.plannerMemory.findMany({ where: owned, ...page, select: { interest: true, createdAt: true, expiresAt: true } }),
      tx.savedEvent.findMany({ where: owned, ...page, select: { externalEventId: true, savedAt: true, addedToPlanner: true } }),
      tx.plannerSyncDevice.findMany({ where: owned, ...page,
        select: { label: true, createdAt: true, expiresAt: true, revokedAt: true } }),
      tx.psAiaAvailabilityGrant.findMany({ where: owned, ...page,
        select: { id: true, consumerId: true, startsAt: true, endsAt: true, createdAt: true, expiresAt: true, revokedAt: true } }),
      tx.psAiaAvailabilityAccess.findMany({ where: { grant: owned }, ...page, select: { grantId: true, accessedAt: true } }),
      tx.accountDeletionRequest.findMany({ where: owned, ...page, select: { requestedAt: true, cancelledAt: true } }),
      tx.weekend.findMany({ where: owned, ...page,
        select: { id: true, title: true, startDate: true, endDate: true, totalSpent: true, budgetTarget: true, score: true, createdAt: true } }),
      tx.plannedActivity.findMany({ where: { weekend: owned, activity: owned }, ...page,
        select: { weekendId: true, activityId: true, date: true, startTime: true, durationMin: true, cost: true,
          completed: true, rating: true } }),
      tx.budgetLog.findMany({ where: owned, ...page,
        select: { amount: true, category: true, direction: true, note: true, occurredAt: true } }),
      tx.planningGroup.findMany({ where: { ownerId: userId }, ...page, select: { id: true, name: true } }),
      tx.planningGroupMember.findMany({ where: owned, ...batch, orderBy: { groupId: "asc" },
        select: { groupId: true, role: true, state: true, invitationExpiresAt: true } }),
      tx.groupItineraryItem.findMany({
        where: { group: readableGroup, sourceSlot: { ...owned, cancelledAt: null, user: eligible } }, ...page,
        select: { groupId: true, sourceSlotId: true, title: true, startsAt: true, endsAt: true, timeZone: true },
      }),
      tx.groupExpenseShare.findMany({
        where: { ...owned, user: eligible, allocation: { group: readableGroup, shares: { every: { user: eligible } } } },
        ...batch, orderBy: { allocationId: "asc" },
        select: { allocationId: true, amountMinor: true, allocation: { select: {
          groupId: true, participantCount: true, _count: { select: { shares: true } },
          sourceExpense: { select: { period: { select: { currency: true } } } },
        } } },
      }),
      tx.itineraryDraft.findMany({ where: { ...owned, budget: owned }, ...page,
        select: { id: true, budgetId: true, expiresAt: true, items: true } }),
      tx.inventoryHold.findMany({ where: owned, ...page, select: {
        id: true, inventoryId: true, quantity: true, expiresAt: true, releasedAt: true, confirmedAt: true,
        cancelledAt: true, quoteCurrency: true, quoteTotalMinor: true,
      } }),
      tx.planningGroupReport.findMany({ where: owned, ...page, select: { groupId: true, category: true, createdAt: true } }),
      tx.planningGroupMessage.findMany({ where: { authorId: userId, withdrawnAt: null }, ...page,
        select: { id: true, groupId: true, body: true, createdAt: true } }),
      tx.merchantListingDraft.findMany({ where: { application: owned, withdrawnAt: null }, ...page, select: merchantDraftFields }),
    ]);
    const collections = [availability, activities, slots, goals, budgets, commitments, expenses, memory, savedEvents,
      devices, grants, grantAccesses, deletionRequests, weekends, plannedActivities, budgetHistory,
      ownedGroups, memberships, publications, shares, drafts, reservations, groupReports, groupMessages, merchantListingDrafts];
    const hasMore = collections.some(rows => rows.length > limit);
    if (part === undefined && hasMore) return { outcome: "too_large" } as const;
    for (const rows of collections) if (rows.length > limit) rows.pop();
    return { outcome: "ready", archive: {
      version: 1, profile, availability, slots, goals, memory, savedEvents, merchantListingDrafts,
      ...(part !== undefined && { pagination: { part, nextPart: hasMore ? part + 1 : null } }),
      privacy: { devices, grants, grantAccesses, deletionRequests },
      legacy: { weekends, plannedActivities, budgetHistory },
      groups: { ownedGroups, memberships, publications, reports: groupReports, messages: groupMessages, expenseShares: shares
        .filter(({ allocation }) => allocation._count.shares === allocation.participantCount)
        .map(({ allocationId, amountMinor, allocation }) => ({
          allocationId, groupId: allocation.groupId, amountMinor: amountMinor.toString(), currency: allocation.sourceExpense.period.currency,
        })) },
      activities: activities.map(row => ({ ...row, costMinor: row.costMinor?.toString() ?? null })),
      budgets: budgets.map(row => ({ ...row, limitMinor: row.limitMinor.toString() })),
      commitments: commitments.map(row => ({ ...row, amountMinor: row.amountMinor.toString() })),
      expenses: expenses.map(row => ({ ...row, amountMinor: row.amountMinor.toString() })),
      itineraryDrafts: drafts.flatMap(({ id, budgetId, expiresAt, items }) => {
        const draft = parseItineraryApproval({ operationId: id, budgetId, items });
        return draft ? [{ budgetId, expiresAt, items: draft.items }] : [];
      }),
      reservations: reservations.map(row => ({ ...row, quoteTotalMinor: row.quoteTotalMinor?.toString() ?? null })),
    } } as const;
  }, { isolationLevel: "RepeatableRead" });
}
