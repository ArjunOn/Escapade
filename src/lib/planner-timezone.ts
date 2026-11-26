export function localSlotInstants(date: string, time: string, timeZone: string): string[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) return [];
  const wall = Date.parse(date + "T" + time + ":00.000Z");
  if (!Number.isFinite(wall) || new Date(wall).toISOString().slice(0, 10) !== date) return [];

  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone, calendar: "iso8601", numberingSystem: "latn",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  });
  const namedTime = (instant: number) => {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(instant)).map(part => [part.type, part.value]));
    return parts.year.padStart(4, "0") + "-" + parts.month + "-" + parts.day +
      "T" + parts.hour + ":" + parts.minute + ":" + parts.second + ".000Z";
  };
  const matches = new Set<string>();
  // Probe both sides of a nearby offset transition, then round-trip each candidate.
  for (let hour = -36; hour <= 36; hour += 3) {
    const sample = wall + hour * 3_600_000;
    const offset = Date.parse(namedTime(sample)) - sample;
    const candidate = wall - offset;
    if (Number.isFinite(candidate) && Date.parse(namedTime(candidate)) === wall) {
      matches.add(new Date(candidate).toISOString());
    }
  }
  return [...matches].sort();
}
