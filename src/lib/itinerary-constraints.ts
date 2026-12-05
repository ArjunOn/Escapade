import type { PrismaClient } from "@prisma/client";
import { readPlannerPreferences } from "./planner-preferences.ts";
import { readAvailability } from "./owned-availability.ts";
import { getBudgetSummary } from "./budget-period.ts";
import { readPlannerMemory } from "./planner-memory.ts";
import { readPlannerTravelStops, readPlannerOccupancy } from "./planner-occupancy.ts";
import { defaultTravelMode } from "./planner-travel-mode.ts";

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
    const preferences = await readPlannerPreferences(tx, userId);
    const travelMode = preferences?.travelMode ?? defaultTravelMode;
    const travelStops = await readPlannerTravelStops(tx, userId, from, to, travelMode);
    const memory = await readPlannerMemory(tx, userId, from);
    return { budget, travelStops, travelMode, memoryInterests: memory.items.map(item => item.interest),
      preferences, availability: await readAvailability(tx, userId), occupied: slots.map(slot => ({
      startsAt: slot.startsAt.toISOString(), endsAt: slot.endsAt.toISOString(),
    })) };
  }, { isolationLevel: "RepeatableRead" });
}
