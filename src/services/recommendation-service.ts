/**
 * Recommendation Service
 * Bridges the Zustand store context with the real scoring engine.
 * Fetches catalog listings from the API and scores them for the current user.
 */

import type { CatalogEvent } from "@/lib/types/catalog";
import { scoreEvents, type RecommendationContext, type ScoredEvent } from "../lib/recommendation-engine.ts";
import type { AvailabilityWindow } from "@/lib/types";
import { isNonnegativeMinorAmount } from "../lib/budget-display.ts";

export interface LocalRecommendationParams {
  subject: string;
  userPreferences: string[];
  userVibes: string[];
  weeklyBudgetRemainingMinor: string;
  userLat?: number;
  userLng?: number;
  availabilityWindows: AvailabilityWindow[];
}

/**
 * Client-side: fetch events from our API and score them.
 * Call this from a React component with useEffect.
 */
export async function fetchAndScoreRecommendations(
  params: LocalRecommendationParams,
  topN = 6,
  signal?: AbortSignal
): Promise<ScoredEvent[]> {
  try {
    const lat = params.userLat ?? 42.3314;
    const lng = params.userLng ?? -83.0458;
    const budgetRemainingMinor = isNonnegativeMinorAmount(params.weeklyBudgetRemainingMinor)
      ? params.weeklyBudgetRemainingMinor : "0";

    const query = new URLSearchParams({
      lat: String(lat),
      lng: String(lng),
      days: "14",
      limit: "60",
    });
    query.set("maxCostMinor", budgetRemainingMinor);

    const [res, synced] = await Promise.all([
      fetch(`/api/events?${query}`, { signal }),
      fetch("/api/v1/planner/preferences", {
        signal, cache: "no-store", headers: { "X-Escapade-Subject": params.subject },
      }).then(async response => {
        if (!response.ok) return null;
        const data: { preferences: { interests: string[]; vibes: string[] } | null } = await response.json();
        return data.preferences;
      }).catch(() => null),
    ]);
    if (!res.ok) return [];

    const data: { events?: CatalogEvent[] } = await res.json();
    const events = (data.events || []).map((e) => ({
      ...e,
      startDateTime: new Date(e.startDateTime),
      endDateTime: e.endDateTime == null ? null : new Date(e.endDateTime),
    }));

    const context: RecommendationContext = {
      userLat: lat,
      userLng: lng,
      userPreferences: synced?.interests ?? params.userPreferences,
      userVibes: synced?.vibes ?? params.userVibes,
      weeklyBudgetRemainingMinor: budgetRemainingMinor,
      availabilityWindows: params.availabilityWindows,
    };

    return scoreEvents(events, context, topN);
  } catch {
    return [];
  }
}
