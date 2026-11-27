import type { PrismaClient } from "@prisma/client";

const limit = 1000;
const page = { take: limit + 1, orderBy: { id: "asc" } } as const;

export async function readAccountExport(db: Pick<PrismaClient, "$transaction">, userId: string) {
  return db.$transaction(async tx => {
    const owned = { userId };
    const ledger = { period: owned };
    const profile = await tx.user.findFirst({
      where: { id: userId, authUserId: { not: null } },
      select: { name: true, email: true, createdAt: true, city: true, lat: true, lng: true, radiusMi: true,
        availabilityTimeZone: true, plannerMemoryAllowed: true, plannerPreference: { select: { interests: true, vibes: true } } },
    });
    if (!profile) return { outcome: "missing" } as const;
    const [availability, activities, slots, goals, budgets, commitments, expenses, memory, savedEvents] = await Promise.all([
      tx.userAvailability.findMany({ where: owned, ...page, select: { dayOfWeek: true, startHour: true, endHour: true, label: true } }),
      tx.activity.findMany({ where: owned, ...page, select: { id: true, title: true, description: true, category: true,
        costMinor: true, baseCost: true, createdAt: true } }),
      tx.plannerSlot.findMany({ where: owned, ...page, select: { id: true, title: true, startsAt: true, endsAt: true, timeZone: true,
        customActivityId: true, cancelledAt: true, completedAt: true, reflection: true } }),
      tx.goal.findMany({ where: owned, ...page, select: { id: true, title: true, description: true,
        type: true, category: true, targetValue: true, currentValue: true, unit: true, deadline: true,
        status: true, syncedCompletion: true, createdAt: true, updatedAt: true } }),
      tx.budgetPeriod.findMany({ where: owned, ...page, select: { id: true, currency: true, limitMinor: true, startsAt: true, endsAt: true } }),
      tx.budgetCommitment.findMany({ where: ledger, ...page, select: { id: true, periodId: true, amountMinor: true,
        plannerSlotId: true, cancelledAt: true } }),
      tx.budgetExpense.findMany({ where: ledger, ...page, select: { id: true, periodId: true, commitmentId: true,
        amountMinor: true, description: true, occurredAt: true } }),
      tx.plannerMemory.findMany({ where: owned, ...page, select: { interest: true, createdAt: true, expiresAt: true } }),
      tx.savedEvent.findMany({ where: owned, ...page, select: { externalEventId: true, savedAt: true, addedToPlanner: true } }),
    ]);
    if ([availability, activities, slots, goals, budgets, commitments, expenses, memory, savedEvents]
      .some(rows => rows.length > limit)) return { outcome: "too_large" } as const;
    return { outcome: "ready", archive: {
      version: 1, profile, availability, slots, goals, memory, savedEvents,
      activities: activities.map(row => ({ ...row, costMinor: row.costMinor?.toString() ?? null })),
      budgets: budgets.map(row => ({ ...row, limitMinor: row.limitMinor.toString() })),
      commitments: commitments.map(row => ({ ...row, amountMinor: row.amountMinor.toString() })),
      expenses: expenses.map(row => ({ ...row, amountMinor: row.amountMinor.toString() })),
    } } as const;
  }, { isolationLevel: "RepeatableRead" });
}
