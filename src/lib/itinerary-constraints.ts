import type { PrismaClient } from "@prisma/client";
import { readPlannerPreferences } from "./planner-preferences.ts";
import { readAvailability } from "./owned-availability.ts";
import { getBudgetSummary } from "./budget-period.ts";
import { readPlannerMemory } from "./planner-memory.ts";

export async function loadItineraryConstraints(
  db: Pick<PrismaClient, "$transaction">,
  userId: string,
  budgetId: string | null,
  from: Date,
  to: Date,
) {
  return db.$transaction(async tx => {
    const budget = budgetId ? await getBudgetSummary(tx, userId, budgetId) : null;
    if (budgetId && (!budget || budget.currency !== "USD")) return null;
    const slots = await tx.plannerSlot.findMany({
      where: { userId, cancelledAt: null, startsAt: { lt: to }, endsAt: { gt: from } },
      select: { startsAt: true, endsAt: true },
    });
    const memory = await readPlannerMemory(tx, userId, from);
    return { budget, memoryInterests: memory.items.map(item => item.interest),
      preferences: await readPlannerPreferences(tx, userId), availability: await readAvailability(tx, userId), occupied: slots.map(slot => ({
      startsAt: slot.startsAt.toISOString(), endsAt: slot.endsAt.toISOString(),
    })) };
  }, { isolationLevel: "RepeatableRead" });
}
