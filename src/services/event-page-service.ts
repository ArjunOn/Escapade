/**
 * Events that venues describe on their own web pages with schema.org markup, the same details search engines read.
 * Docs: https://schema.org/Event
 */

import { readBoundedText } from "../lib/bounded-json.ts";
import type { LocalEventFeed } from "../lib/local-event-feeds.ts";
import { localSlotInstants } from "../lib/planner-timezone.ts";
import type { FeedEvent } from "./local-feed-service.ts";

const MAX_EVENT_PAGES = 60;
// Keeps a site that asks for a delay well inside the import's five minutes.
const MAX_DELAYED_SECONDS = 150;
const PAGES_AT_ONCE = 4;
const MAX_PAGE_BYTES = 3 * 1024 * 1024;
const DAY = 86_400_000;

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const list = (value: unknown) => (Array.isArray(value) ? value : value === undefined || value === null ? [] : [value]);
const text = (value: unknown) => (typeof value === "string" ? value : undefined);

async function readPage(url: string) {
  const response = await fetch(url, {
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15_000),
    headers: { Accept: "text/html", "User-Agent": "EscapadeEventBot/1.0 (+https://escapade-delta.vercel.app)" },
  });
  if (!response.ok) throw new Error("Event page returned an unsuccessful response");
  const page = await readBoundedText(response.body, MAX_PAGE_BYTES);
  if (page.outcome !== "ready") throw new Error("Event page could not be read");
  return page.text;
}

function eventNodes(html: string): Json[] {
  const find = (value: unknown): Json[] => {
    if (Array.isArray(value)) return value.flatMap(find);
    if (!isObject(value)) return [];
    return list(value["@type"]).some(type => typeof type === "string" && type.endsWith("Event")) && value.startDate
      ? [value] : Object.values(value).flatMap(find);
  };
  return [...html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].flatMap(([, json]) => {
    try { return find(JSON.parse(json)); } catch { return []; }
  });
}

// Several of these sites publish a wrong UTC offset beside the right clock time, so only the clock time is used.
function localInstant(value: unknown) {
  const [, date, time] = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(text(value) ?? "") ?? [];
  return date ? localSlotInstants(date, time, "America/Detroit")[0] : undefined;
}

function venueOf(location: unknown, feed: LocalEventFeed): FeedEvent["venue"] {
  const [place] = list(location).filter(isObject);
  const address = place?.address;
  if (isObject(address)) return { venue: text(place.name), address: text(address.streetAddress), city: text(address.addressLocality) };
  const written = text(address)?.trim();
  return written ? { city: written.toLowerCase().includes(feed.city.toLowerCase()) ? feed.city : written } : {};
}

function toFeedEvent(node: Json, html: string, pageUrl: string | null, feed: LocalEventFeed): FeedEvent | null {
  const start = localInstant(node.startDate);
  const own = URL.canParse(text(node.url) ?? "") ? new URL(text(node.url)!) : null;
  const url = own?.host === feed.host ? own.href : pageUrl;
  if (!start || !url) return null;
  const end = localInstant(node.endDate);
  const length = end ? Date.parse(end) - Date.parse(start) : 0;
  const meta = (name: string) => new RegExp(`<meta[^>]*property="og:${name}"[^>]*content="([^"]*)"`, "i").exec(html)?.[1];
  const stamp = (instant: string) => instant.slice(0, 19).replace("T", " ");
  const offers = list(node.offers).filter(isObject);
  const [image] = list(node.image);
  return {
    id: new URL(url).pathname, url,
    // Squarespace adds " — Site name" to every title.
    title: /squarespace/i.test(html) ? text(node.name)?.replace(/\s+— [^—]*$/, "") : text(node.name),
    description: (text(node.description) || (pageUrl ? meta("description") : ""))
      // Some sites encode the markup a second time and leave escapes such as \' in the text.
      ?.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\\n|[\r\n]+/g, "<br>").replace(/\\(?=['"])/g, ""),
    status: /Cancelled|Postponed/.test(text(node.eventStatus) ?? "") ? "cancelled" : "publish",
    is_virtual: /Online/.test(text(node.eventAttendanceMode) ?? ""),
    utc_start_date: stamp(start),
    // A run of several nights is listed at its first one, without an end days later.
    utc_end_date: end && length > 0 && length <= DAY ? stamp(end) : undefined,
    cost: node.isAccessibleForFree === true ? "Free" : "",
    cost_details: {
      currency_code: text(offers[0]?.priceCurrency),
      values: offers.flatMap(offer => [offer.price, offer.lowPrice, offer.highPrice]).filter(price => price !== undefined && price !== null).map(String),
    },
    image: { url: (isObject(image) ? text(image.url) : text(image) ?? (pageUrl ? meta("image") : undefined))?.replace(/^http:/, "https:") },
    venue: venueOf(node.location, feed),
  };
}

/** Reads a venue's list page and the event pages it links to. One unreadable event page does not stop the others. */
export async function fetchEventPages(feed: LocalEventFeed, page: string, daysAhead: number): Promise<FeedEvent[]> {
  const listUrl = `https://${feed.host}${page}`;
  const listing = await readPage(listUrl);
  const found = eventNodes(listing).map(node => toFeedEvent(node, listing, null, feed));
  const links = new Set<string>();
  if (feed.eventPath) for (const [, href] of listing.matchAll(/href=["']([^"'#?\s]+)/gi)) {
    if (!URL.canParse(href, listUrl)) continue;
    const { protocol, host, pathname } = new URL(href, listUrl);
    if (protocol === "https:" && host === feed.host && pathname !== page && pathname.startsWith(feed.eventPath) &&
        !/\/feed\/?$/.test(pathname)) links.add(`https://${host}${pathname}`);
  }
  const delay = feed.crawlDelaySeconds;
  const pages = [...links].slice(0, delay ? Math.floor(MAX_DELAYED_SECONDS / delay) : MAX_EVENT_PAGES);
  const atOnce = delay ? 1 : PAGES_AT_ONCE;
  let failed = 0;
  for (let index = 0; index < pages.length; index += atOnce) {
    if (delay) await new Promise(resolve => setTimeout(resolve, delay * 1000));
    found.push(...(await Promise.all(pages.slice(index, index + atOnce).map(async url => {
      try {
        const html = await readPage(url);
        return eventNodes(html).map(node => toFeedEvent(node, html, url, feed));
      } catch { failed++; return []; }
    }))).flat());
  }
  // A site that changed its layout should be reported, not look like a quiet month.
  if (failed === pages.length && !found.length) throw new Error("No events could be read");
  const now = Date.now();
  const events = new Map<string | number, FeedEvent>();
  for (const event of found) {
    const start = event && Date.parse(event.utc_start_date!.replace(" ", "T") + "Z");
    if (event && start && start >= now && start <= now + daysAhead * DAY && !events.has(event.id)) events.set(event.id, event);
  }
  return [...events.values()].sort((a, b) => a.utc_start_date!.localeCompare(b.utc_start_date!));
}
