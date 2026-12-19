import { formatLedgerAmount, isNonnegativeMinorAmount } from "./budget-display.ts";
import { defaultTravelMode, travelModes, travelTimeMs, type TravelMode } from "./planner-travel-mode.ts";

type Event = {
  id?: string;
  title: string;
  startDateTime: Date | string;
  endDateTime?: Date | string | null;
  costMinor?: string | bigint | null;
  costMaxMinor?: string | bigint | null;
  currency?: string | null;
  isFree?: boolean;
  isVirtual?: boolean;
  lat?: number | null;
  lng?: number | null;
};

function eventLocation(event: Pick<Event, "lat" | "lng" | "isVirtual">) {
  const { lat, lng } = event;
  return !event.isVirtual && typeof lat === "number" && Number.isFinite(lat) && Math.abs(lat) <= 90 &&
    typeof lng === "number" && Number.isFinite(lng) && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

function estimatedTravelMs(first: NonNullable<ReturnType<typeof eventLocation>>, second: typeof first, mode: TravelMode) {
  const radians = Math.PI / 180;
  const haversine = Math.sin((first.lat - second.lat) * radians / 2) ** 2 +
    Math.cos(first.lat * radians) * Math.cos(second.lat * radians) *
      Math.sin((first.lng - second.lng) * radians / 2) ** 2;
  const miles = 2 * 3958.8 * Math.asin(Math.sqrt(Math.min(1, haversine)));
  return travelTimeMs(miles, mode);
}

function interval(start: Date | string, end: Date | string) {
  const from = new Date(start).getTime();
  const to = new Date(end).getTime();
  return Number.isFinite(from) && Number.isFinite(to) && from < to ? { from, to } : null;
}

type LocatedInterval = NonNullable<ReturnType<typeof interval>> & {
  location: NonNullable<ReturnType<typeof eventLocation>>;
};

export type TravelStop = { startsAt: Date; endsAt: Date; lat: number | null; lng: number | null; isVirtual: boolean };

function locatedInterval(stop: TravelStop): LocatedInterval | null {
  const slot = interval(stop.startsAt, stop.endsAt);
  const location = eventLocation(stop);
  return slot && location ? { ...slot, location } : null;
}

function travelGapTooShort(first: LocatedInterval, second: LocatedInterval, mode: TravelMode) {
  return Math.max(first.from - second.to, second.from - first.to) < estimatedTravelMs(first.location, second.location, mode);
}

export function hasTravelGapConflict(stop: TravelStop, otherStops: readonly TravelStop[], mode = defaultTravelMode) {
  const proposed = locatedInterval(stop);
  return proposed !== null && otherStops.some(other => {
    const current = locatedInterval(other);
    return current !== null && (proposed.to <= current.from || current.to <= proposed.from) && travelGapTooShort(proposed, current, mode);
  });
}

export function itineraryBudgetMinor(budget: string): string {
  return isNonnegativeMinorAmount(budget) ? budget : "0";
}

function catalogMinor(value: string | bigint | null | undefined) {
  if (typeof value === "bigint") {
    const maximum = BigInt("9223372036854775807");
    return value >= BigInt(0) && value <= maximum ? value.toString() : null;
  }
  return isNonnegativeMinorAmount(value) ? value : null;
}

export function selectItinerary(
  candidates: readonly Event[],
  budget: string,
  occupied: readonly { startsAt: string; endsAt: string }[],
  now: Date,
  existingVenues: readonly TravelStop[] = [],
  mode = defaultTravelMode,
) {
  const blocked = occupied.map(slot => interval(slot.startsAt, slot.endsAt)).filter(slot => slot !== null);
  const located = existingVenues.map(locatedInterval).filter(stop => stop !== null);
  const items: { eventId?: string; title: string; startsAt: string; endsAt: string; amountMinor: string }[] = [];
  const limit = BigInt(itineraryBudgetMinor(budget));
  let total = BigInt(0);
  for (const event of candidates) {
    if (items.length === 6) break;
    if (!event.endDateTime || !event.title?.trim()) continue;
    const slot = interval(event.startDateTime, event.endDateTime);
    if (!slot || slot.from < now.getTime() || blocked.some(other => slot.from < other.to && other.from < slot.to)) continue;
    const location = eventLocation(event);
    if (location && located.some(other => travelGapTooShort({ ...slot, location }, other, mode))) continue;

    const costMinor = catalogMinor(event.costMinor);
    const costMaxMinor = event.costMaxMinor == null ? costMinor : catalogMinor(event.costMaxMinor);
    if (costMinor === null || costMaxMinor === null) continue;
    const amountMinor = BigInt(costMinor) > BigInt(costMaxMinor) ? costMinor : costMaxMinor;
    if (amountMinor === "0" && event.isFree !== true) continue;
    if (amountMinor !== "0" && event.currency !== "USD") continue;
    const amount = BigInt(amountMinor);
    if (total + amount > limit) continue;

    total += amount;
    blocked.push(slot);
    if (location) located.push({ ...slot, location });
    items.push({ eventId: event.id, title: event.title, startsAt: new Date(slot.from).toISOString(),
      endsAt: new Date(slot.to).toISOString(), amountMinor });
  }
  items.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  return { items, totalMinor: total.toString() };
}

export function renderItinerary(itinerary: ReturnType<typeof selectItinerary>, mode = defaultTravelMode) {
  if (!itinerary.items.length) return "No recently checked catalog events fit the available time and budget.";
  const rows = itinerary.items.map(item => {
    const title = item.title.replace(/[\r\n]+/g, " ").replace(/\*/g, "");
    const from = item.startsAt.replace("T", " ").slice(0, 16);
    const to = item.endsAt.replace("T", " ").slice(0, 16);
    return "- **" + title + "** · " + from + " to " + to + " UTC · " + formatLedgerAmount(item.amountMinor, "USD");
  });
  return "## Suggested itinerary\n\n" + rows.join("\n") +
    "\n\n**Estimated total: " + formatLedgerAmount(itinerary.totalMinor, "USD") + "**" +
    `\n\nTravel gaps between known venues use straight-line estimates (${travelModes[mode]}). Check your route before leaving.`;
}
