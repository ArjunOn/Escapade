import type { AppState, UserProfile } from "./types.ts";

/** The onboarding answers kept with the sign-in account, so any browser can load them. */
export type SavedProfile = { profile: Omit<UserProfile, "email" | "bio">; weeklyBudget: number };

const texts = (value: unknown) => Array.isArray(value)
  ? value.filter((item): item is string => typeof item === "string").slice(0, 50) : [];
const within = (value: unknown, limit: number) => typeof value === "number" && Math.abs(value) <= limit ? value : undefined;

export function toSavedProfile({ userProfile, weeklySavingsGoal }: Pick<AppState, "userProfile" | "weeklySavingsGoal">): SavedProfile | null {
  if (!userProfile?.onboardingCompleted) return null;
  const { name, vibes, preferences, budgetTier, location, lat, lng } = userProfile;
  return { profile: { name, vibes, preferences, budgetTier, location, lat, lng, onboardingCompleted: true }, weeklyBudget: weeklySavingsGoal };
}

/** People can edit their own sign-in metadata, so every field is checked. */
export function readSavedProfile(value: unknown): SavedProfile | null {
  const { profile, weeklyBudget } = (value ?? {}) as { profile?: Record<string, unknown> | null; weeklyBudget?: unknown };
  if (!profile || typeof profile.name !== "string" || !profile.name.trim() || profile.onboardingCompleted !== true) return null;
  const { name, vibes, preferences, budgetTier, location } = profile;
  const lat = within(profile.lat, 90);
  const lng = within(profile.lng, 180);
  const located = lat !== undefined && lng !== undefined;
  return {
    profile: {
      name: name.slice(0, 120), vibes: texts(vibes), preferences: texts(preferences),
      budgetTier: budgetTier === "frugal" || budgetTier === "luxury" ? budgetTier : "moderate",
      location: typeof location === "string" ? location.slice(0, 200) : "",
      lat: located ? lat : undefined, lng: located ? lng : undefined, onboardingCompleted: true,
    },
    weeklyBudget: typeof weeklyBudget === "number" && Number.isFinite(weeklyBudget) && weeklyBudget > 0 ? weeklyBudget : 0,
  };
}
