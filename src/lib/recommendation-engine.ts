/**
 * Real Multi-Signal Recommendation Engine
 * Scores ExternalEvents using: interest match, budget fit, time fit, distance, recency
 */

import { isNonnegativeMinorAmount } from "./budget-display.ts";

export interface AvailabilityWindow {
  dayOfWeek: number; // 0=Sun, 1=Mon...6=Sat
  startHour: number;
  endHour: number;
}

export interface EventForScoring {
  id: string;
  title: string;
  category: string | null;
  tags: string[];
  startDateTime: Date;
  endDateTime?: Date | null;
  currency?: string;
  cost: string;
  costMinor: string | null;
  isFree: boolean;
  isVirtual: boolean;
  lat: number | null;
  lng: number | null;
  locationName: string | null;
  city: string | null;
  url: string;
  imageUrl: string | null;
  sourceName: string;
  costMax?: string | null;
  costMaxMinor: string | null;
}

export interface ScoredEvent extends EventForScoring {
  score: number;
  reason: string;
  matchedTags: string[];
}

export interface RecommendationContext {
  userLat?: number;
  userLng?: number;
  userPreferences: string[]; // interests like "Jazz", "Hiking", "Art"
  userVibes: string[];        // mood/vibe like "Relaxation", "Social"
  weeklyBudgetRemainingMinor: string;
  availabilityWindows: AvailabilityWindow[];
}

export function haversineMiles(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 3958.8;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function fitsAvailability(event: EventForScoring, windows: AvailabilityWindow[]): boolean {
  const { startDateTime: start, endDateTime: end } = event;
  if (!Number.isFinite(start.getTime())) return false;
  if (end && (!Number.isFinite(end.getTime()) || end <= start)) return false;
  if (windows.length === 0) return true;

  return windows.some(({ dayOfWeek, startHour, endHour }) => {
    if (start.getDay() !== dayOfWeek || startHour < 0 || endHour > 24 ||
        !Number.isInteger(startHour) || !Number.isInteger(endHour) || startHour >= endHour) return false;
    const opens = new Date(start);
    opens.setHours(startHour, 0, 0, 0);
    const closes = new Date(start);
    closes.setHours(endHour, 0, 0, 0);
    return start >= opens && start < closes && (!end || end <= closes);
  });
}

function fitsBudget(event: EventForScoring, remainingMinor: string): boolean {
  if (!isNonnegativeMinorAmount(event.costMinor)) return false;
  if (event.costMax != null && !isNonnegativeMinorAmount(event.costMaxMinor)) return false;
  if (event.costMax == null && event.costMaxMinor !== null && !isNonnegativeMinorAmount(event.costMaxMinor)) return false;
  const minimum = BigInt(event.costMinor);
  const maximum = event.costMaxMinor === null || BigInt(event.costMaxMinor) < minimum
    ? minimum : BigInt(event.costMaxMinor);
  if (maximum === BigInt(0)) return event.isFree;
  return (event.currency ?? "USD") === "USD" && isNonnegativeMinorAmount(remainingMinor) &&
    maximum <= BigInt(remainingMinor);
}

function getDistanceScore(event: EventForScoring, userLat?: number, userLng?: number): number {
  if (event.isVirtual) return 0.8; // virtual events are always somewhat relevant
  if (userLat == null || userLng == null || event.lat == null || event.lng == null) return 0.5;
  const miles = haversineMiles(userLat, userLng, event.lat, event.lng);
  if (miles <= 5) return 1;
  if (miles <= 15) return 0.8;
  if (miles <= 30) return 0.5;
  return 0.2;
}

function getInterestScore(event: EventForScoring, preferences: string[], vibes: string[]): {
  score: number;
  matched: string[];
} {
  const allPrefs = [...preferences, ...vibes].map(p => p.trim().toLowerCase()).filter(Boolean);
  const eventTerms = [
    ...(event.tags || []),
    event.category || "",
    event.title,
  ].map(t => t.trim().toLowerCase()).filter(Boolean);

  const matched: string[] = [];
  let score = 0;

  for (const pref of allPrefs) {
    if (eventTerms.some(t => t.includes(pref) || pref.includes(t))) {
      matched.push(pref);
      score += 1;
    }
  }

  return { score: Math.min(score / Math.max(allPrefs.length, 1), 1), matched };
}

export function scoreEvents(
  events: EventForScoring[],
  context: RecommendationContext,
  topN = 10
): ScoredEvent[] {
  const { userLat, userLng, userPreferences, userVibes, weeklyBudgetRemainingMinor, availabilityWindows } = context;

  return events
    .filter(event => fitsBudget(event, weeklyBudgetRemainingMinor) && fitsAvailability(event, availabilityWindows))
    .map(event => {
      const { score: interestScore, matched } = getInterestScore(event, userPreferences, userVibes);
      const timeScore = availabilityWindows.length ? 1 : 0.5;
      const distScore = getDistanceScore(event, userLat, userLng);

      // Weighted composite score
      const score =
        interestScore * 0.40 +
        0.30 +
        timeScore     * 0.15 +
        distScore     * 0.15;

      const reasons: string[] = [];
      if (matched.length > 0) reasons.push(`matches your interest in ${matched.slice(0, 2).join(" & ")}`);
      const free = event.isFree && event.costMinor === "0" &&
        (event.costMaxMinor === null || event.costMaxMinor === "0");
      reasons.push(free ? "free to attend" : "fits your budget");
      if (timeScore === 1) reasons.push(event.endDateTime ? "fits your schedule" : "starts during your availability");
      if (distScore >= 0.8 && !event.isVirtual) reasons.push("nearby");
      if (event.isVirtual) reasons.push("attend from home");

      return {
        ...event,
        score,
        reason: reasons.join(" · ") || "well-rounded pick for your weekend",
        matchedTags: matched,
      };
    })
    .sort((a, b) => b.score - a.score || a.startDateTime.getTime() - b.startDateTime.getTime() ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .slice(0, topN);
}
