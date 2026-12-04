import { formatLedgerAmount, usdInputToMinor } from "./budget-display.ts";

type Event = {
  id?: string;
  title: string;
  startDateTime: Date | string;
  endDateTime?: Date | string | null;
  cost?: number | null;
  costMax?: number | null;
  currency?: string | null;
  isFree?: boolean;
};

function interval(start: Date | string, end: Date | string) {
  const from = new Date(start).getTime();
  const to = new Date(end).getTime();
  return Number.isFinite(from) && Number.isFinite(to) && from < to ? { from, to } : null;
}

export function itineraryBudgetMinor(budget: number | string): string {
  return typeof budget === "string"
    ? (/^\d+$/.test(budget) ? budget : "0")
    : usdInputToMinor(String(budget)) ?? "0";
}

export function selectItinerary(
  candidates: readonly Event[],
  budget: number | string,
  occupied: readonly { startsAt: string; endsAt: string }[],
  now: Date,
) {
  const blocked = occupied.map(slot => interval(slot.startsAt, slot.endsAt)).filter(slot => slot !== null);
  const items: { eventId?: string; title: string; startsAt: string; endsAt: string; amountMinor: string }[] = [];
  const limit = BigInt(itineraryBudgetMinor(budget));
  let total = BigInt(0);
  for (const event of candidates) {
    if (items.length === 6) break;
    if (!event.endDateTime || !event.title?.trim()) continue;
    const slot = interval(event.startDateTime, event.endDateTime);
    if (!slot || slot.from < now.getTime() || blocked.some(other => slot.from < other.to && other.from < slot.to)) continue;

    if (typeof event.cost !== "number" || !Number.isFinite(event.cost) || event.cost < 0) continue;
    const cost = Math.max(event.cost, event.costMax ?? event.cost);
    if (cost === 0 && event.isFree !== true) continue;
    const amountMinor = usdInputToMinor(String(cost));
    if (amountMinor === null || (amountMinor !== "0" && event.currency !== "USD")) continue;
    const amount = BigInt(amountMinor);
    if (total + amount > limit) continue;

    total += amount;
    blocked.push(slot);
    items.push({ eventId: event.id, title: event.title, startsAt: new Date(slot.from).toISOString(),
      endsAt: new Date(slot.to).toISOString(), amountMinor });
  }
  items.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  return { items, totalMinor: total.toString() };
}

export function renderItinerary(itinerary: ReturnType<typeof selectItinerary>) {
  if (!itinerary.items.length) return "No recently checked catalog events fit the available time and budget.";
  const rows = itinerary.items.map(item => {
    const title = item.title.replace(/[\r\n]+/g, " ").replace(/\*/g, "");
    const from = item.startsAt.replace("T", " ").slice(0, 16);
    const to = item.endsAt.replace("T", " ").slice(0, 16);
    return "- **" + title + "** · " + from + " to " + to + " UTC · " + formatLedgerAmount(item.amountMinor, "USD");
  });
  return "## Suggested itinerary\n\n" + rows.join("\n") +
    "\n\n**Estimated total: " + formatLedgerAmount(itinerary.totalMinor, "USD") + "**";
}
