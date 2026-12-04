import type { PrismaClient } from "@prisma/client";
import { readPlannerPreferences } from "./planner-preferences.ts";
import { readAvailability } from "./owned-availability.ts";
import { getBudgetSummary } from "./budget-period.ts";
import { readPlannerMemory } from "./planner-memory.ts";
import { readCatalogTravelStops, readPlannerOccupancy } from "./planner-occupancy.ts";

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
    const slots = await readPlannerOccupancy(tx, userId, from, to);
    const travelStops = await readCatalogTravelStops(tx, userId, from, to);
    const memory = await readPlannerMemory(tx, userId, from);
    return { budget, travelStops, memoryInterests: memory.items.map(item => item.interest),
      preferences: await readPlannerPreferences(tx, userId), availability: await readAvailability(tx, userId), occupied: slots.map(slot => ({
      startsAt: slot.startsAt.toISOString(), endsAt: slot.endsAt.toISOString(),
    })) };
  }, { isolationLevel: "RepeatableRead" });
}
