/**
 * Events that local organisations publish, either through The Events Calendar (WordPress) or on their own event pages.
 * Docs: https://docs.theeventscalendar.com/rest-api/
 */

import { parseProviderEventTimes } from "../lib/provider-event-time.ts";
import { amountInputToMinor } from "../lib/budget-display.ts";
import { catalogCategory } from "../lib/catalog-category.ts";
import { safeEventUrl } from "../lib/event-source.ts";
import type { LocalEventFeed } from "../lib/local-event-feeds.ts";
import { fetchEventPages } from "./event-page-service.ts";

type FeedVenue = { venue?: string; address?: string; city?: string };
export type FeedEvent = {
  id: number | string;
  title?: string;
  excerpt?: string;
  description?: string;
  url?: string;
  status?: string;
  is_virtual?: boolean;
  utc_start_date?: string;
  utc_end_date?: string;
  cost?: string;
  cost_details?: { currency_code?: string; values?: string[] };
  image?: { url?: string } | false;
  categories?: { name?: string }[];
  venue?: FeedVenue | [];
};

const MAX_PAGES = 4;
const OCCURRENCES_PER_TITLE = 3;
const notAnOuting = /\bclosed\b|\b(board|committee|council|commission)\b.*\bmeeting\b/i;
const entities: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " ", hellip: "…", ndash: "–", mdash: "—" };

export function plainText(html: unknown) {
  if (typeof html !== "string") return "";
  return html.replace(/<[^>]*>/g, " ")
    .replace(/&(?:#(\d{1,6})|#x([\da-f]{1,5})|([a-z]+));/gi, (match, decimal, hex, name) => {
      if (name) return entities[name.toLowerCase()] ?? match;
      const code = parseInt(decimal ?? hex, decimal ? 10 : 16);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/\s+/g, " ").replace(/ (?=[.,!?](\s|$))/g, "").trim();
}

async function fetchCalendar(feed: LocalEventFeed, daysAhead: number): Promise<FeedEvent[]> {
  const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
  const events: FeedEvent[] = [];
  let pages = 1;
  for (let page = 1; page <= Math.min(pages, MAX_PAGES); page++) {
    const query = new URLSearchParams({ per_page: "50", page: String(page), start_date: day(0), end_date: day(daysAhead) });
    const response = await fetch(`https://${feed.host}/wp-json/tribe/events/v1/events?${query}`, {
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(20_000),
      headers: { Accept: "application/json", "User-Agent": "EscapadeEventBot/1.0 (+https://escapade-delta.vercel.app)" },
    });
    if (!response.ok) throw new Error("Local event feed returned an unsuccessful response");
    const data = await response.json();
    if (!Array.isArray(data.events)) throw new Error("Local event feed returned an unexpected response");
    events.push(...data.events);
    pages = Number(data.total_pages) || 1;
  }
  return events;
}

export async function fetchLocalFeedEvents(feed: LocalEventFeed, daysAhead: number): Promise<FeedEvent[]> {
  const events = await (feed.page ? fetchEventPages(feed, feed.page, daysAhead) : fetchCalendar(feed, daysAhead));
  // A daily tour would otherwise bury everything else; the daily import brings in the next dates.
  const seen = new Map<string, number>();
  return events.filter(event => {
    const title = plainText(event.title);
    const count = (seen.get(title) ?? 0) + 1;
    seen.set(title, count);
    return title && !notAnOuting.test(title) && count <= OCCURRENCES_PER_TITLE && atFeedCity(event, feed);
  });
}

/** Leaves out shows that are already listed under the same name at the same moment. */
export function withoutListedShows(events: FeedEvent[], listed: { title: string; startDateTime: Date }[]) {
  const key = (title: string, start: number) => title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim() + start;
  const known = new Set(listed.map(show => key(show.title, show.startDateTime.getTime())));
  return events.filter(event => !known.has(key(plainText(event.title), Date.parse(event.utc_start_date?.replace(" ", "T") + "Z"))));
}

const eventVenue = (event: FeedEvent): FeedVenue => Array.isArray(event.venue) ? {} : event.venue ?? {};

// shortcut: feeds carry no coordinates, so events in another city are skipped; add geocoding if a source is mostly off-site
function atFeedCity(event: FeedEvent, feed: LocalEventFeed) {
  const city = plainText(eventVenue(event).city);
  return !city || city.toLowerCase() === feed.city.toLowerCase();
}

export function mapLocalFeedEvent(event: FeedEvent, feed: LocalEventFeed) {
  const instant = (value?: string) => value && value.replace(" ", "T") + "Z";
  const start = instant(event.utc_start_date);
  const end = instant(event.utc_end_date);
  const times = parseProviderEventTimes(start, end === start ? null : end);
  const url = safeEventUrl(event.url);
  const title = plainText(event.title).slice(0, 200);
  if (!times || !url || !title) return null;

  const venue = eventVenue(event);
  // Some sites leave page-builder codes such as [et_pb_row …] in the full text, so a clean excerpt is preferred there.
  const codes = /\[\/?[a-z]+_[^\]]*\]/gi;
  const fullText = event.description?.replace(codes, " ");
  const text = fullText !== event.description && event.excerpt ? event.excerpt : fullText || event.excerpt || "";
  const categories = (event.categories ?? []).map(category => plainText(category.name)).filter(Boolean);
  const currency = event.cost_details?.currency_code || "USD";
  const amounts = (event.cost_details?.values ?? []).map(value => amountInputToMinor(value, currency))
    .filter(amount => amount !== null).map(BigInt).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const isFree = /^free\b/i.test(plainText(event.cost)) && !amounts.some(amount => amount > BigInt(0));
  // Zero beside other words ("kids free") is not the price of the event.
  const prices = amounts.filter(amount => amount > BigInt(0));

  return {
    sourceId: String(event.id),
    sourceName: feed.host,
    title,
    description: text.split(/<\/p>|<br\s*\/?>/i).map(plainText).filter(Boolean)
      .join("\n\n").slice(0, 2000) || null,
    ...times,
    costMinor: prices[0] ?? BigInt(0),
    costMaxMinor: isFree ? BigInt(0) : prices.at(-1) ?? null,
    currency,
    isVirtual: Boolean(event.is_virtual),
    isFree,
    locationName: plainText(venue.venue) || feed.name,
    address: plainText(venue.address) || (venue.venue ? null : feed.address),
    lat: feed.lat,
    lng: feed.lng,
    city: feed.city,
    state: "MI",
    url,
    imageUrl: safeEventUrl(event.image ? event.image.url : null),
    category: catalogCategory([title, ...categories], feed.category),
    tags: categories.slice(0, 10),
    status: event.status === "publish" ? "active" : "cancelled",
  };
}
