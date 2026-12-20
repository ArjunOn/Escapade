import { localEventFeeds } from "./local-event-feeds.ts";

const sourceLabels: Record<string, string> = {
  eventbrite: "Eventbrite", ticketmaster: "Ticketmaster", meetup: "Meetup",
  ...Object.fromEntries(localEventFeeds.map(feed => [feed.host, feed.name])),
};

export const EVENT_SOURCE_FRESHNESS_MS = 86_400_000;

export function eventSourceLabel(source: string) {
  return Object.hasOwn(sourceLabels, source) ? sourceLabels[source] : source || "Unknown source";
}

export function safeEventUrl(value: string | null | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export function eventSourceStatus(checkedAt: string | Date | null | undefined, now = new Date()) {
  const checked = checkedAt == null ? null : new Date(checkedAt);
  if (!checked || !Number.isFinite(+checked) || checked > now) {
    return { freshness: "unknown", checkedAt: null } as const;
  }
  return { freshness: +now - +checked <= EVENT_SOURCE_FRESHNESS_MS ? "recent" : "stale", checkedAt: checked.toISOString() } as const;
}

export function eventSourceMessage(status: ReturnType<typeof eventSourceStatus>) {
  if (status.freshness === "unknown") return "Source check unavailable";
  const timestamp = status.checkedAt.slice(0, 16).replace("T", " ") + " UTC";
  return status.freshness === "stale" ? `Last checked ${timestamp}. Confirm with source.` : `Checked ${timestamp}`;
}
