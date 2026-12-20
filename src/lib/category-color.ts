import type { CSSProperties } from "react";

// First match wins, so the broad words come last.
const tones: [RegExp, string][] = [
  [/music|\bevents?\b/i, "music"],
  [/\bsport|fitness|active/i, "sports"],
  [/food|drink|dining/i, "food"],
  [/\bart|culture|creative|theat|film/i, "arts"],
  [/outdoor|nature/i, "outdoor"],
  [/tech|travel/i, "tech"],
  [/wellness|health|relax/i, "wellness"],
  [/family|budget/i, "family"],
  [/social|community/i, "social"],
];

/** Theme-aware colour for an event, activity, goal or expense category. */
export function categoryColor(category?: string | null) {
  const tone = tones.find(([pattern]) => pattern.test(category ?? ""))?.[1] ?? "other";
  return `var(--color-${tone})`;
}

/** Style for the `tone` and `sunset-tone` classes. */
export const toneStyle = (category?: string | null) => ({ "--tone": categoryColor(category) }) as CSSProperties;
