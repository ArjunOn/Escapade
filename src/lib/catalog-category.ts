// The categories Discover filters by. Providers use their own words, so the first matching rule decides.
const rules: [RegExp, string][] = [
  [/family|kid|child|circus|ice show/i, "Family"],
  [/\bsport|fitness|\brun\b|race|hockey|basketball|football|soccer|baseball|wrestling/i, "Sports & Fitness"],
  [/yoga|wellness|meditation|\bhealth/i, "Wellness"],
  [/market|food|drink|beer|wine|tasting|dinner|brunch|cooking/i, "Food & Drink"],
  [/music|concert|jazz|quartet|quintet|\btrio\b|\bband\b|orchestra|symphony|open (mic|stage)/i, "Music"],
  [/\bart|theat|film|comedy|dance|lecture|exhibit|museum|gallery|\btours?\b/i, "Arts"],
  [/hike|nature|garden|bird|outdoor/i, "Outdoor"],
  [/\btech|coding|startup|robot/i, "Tech"],
];

export function catalogCategory(words: readonly (string | null | undefined)[], fallback = "Community") {
  const text = words.filter(Boolean).join(" ");
  return rules.find(([pattern]) => pattern.test(text))?.[1] ?? fallback;
}
