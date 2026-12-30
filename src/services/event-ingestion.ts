import type { Prisma } from "@prisma/client";

/**
 * Event Ingestion Service
 * Orchestrates fetching from all sources and upserting into DB.
 */

import { fetchEventbriteEvents, mapEventbriteToExternalEvent } from "./eventbrite-service";
import { fetchTicketmasterEvents, mapTicketmasterToExternalEvent } from "./ticketmaster-service";
import { fetchLocalFeedEvents, mapLocalFeedEvent, withoutListedShows } from "./local-feed-service";
import { localEventFeeds } from "../lib/local-event-feeds";
import { invalidateProviderEventCheck } from "../lib/provider-event-verification";

// We use a dynamic import for Prisma to avoid edge runtime issues
async function getPrisma() {
  const { default: prisma } = await import("@/lib/db-utils");
  return prisma;
}

export interface IngestionParams {
  city: string;
  latitude: number;
  longitude: number;
  radiusMiles: number;
  daysAhead: number;
  /** Ticketmaster only: null searches every country in range. */
  countryCode?: string | null;
  sort?: string;
}

export interface IngestionResult {
  source: string;
  fetched: number;
  upserted: number;
  errors: number;
}

type CatalogRow = Omit<Prisma.ExternalEventCreateInput, "sourceCheckedAt">;
const WRITES_AT_ONCE = 5;

async function ingest<T extends { id: unknown }>(
  source: string, load: () => Promise<T[]>, map: (event: T) => CatalogRow | null,
): Promise<IngestionResult> {
  const result: IngestionResult = { source, fetched: 0, upserted: 0, errors: 0 };
  try {
    const events = await load();
    result.fetched = events.length;
    const prisma = await getPrisma();
    const store = async (event: T) => {
      try {
        const row = map(event);
        if (!row) {
          await invalidateProviderEventCheck(prisma, source, String(event.id));
          result.errors++;
          return;
        }
        const checked = { ...row, sourceCheckedAt: new Date() };
        await prisma.externalEvent.upsert({
          where: { sourceId_sourceName: { sourceId: row.sourceId, sourceName: row.sourceName } },
          create: checked,
          update: checked,
        });
        result.upserted++;
      } catch {
        result.errors++;
        console.error(`[Ingestion] ${source} catalog update failed`);
      }
    };
    // New listings go in together, because a first import of a city would take most of a minute one by one.
    const known = new Set((await prisma.externalEvent.findMany({
      where: { sourceName: source, sourceId: { in: events.map(event => String(event.id)) } }, select: { sourceId: true },
    })).map(row => row.sourceId));
    const isNew = (event: T) => !known.has(String(event.id));
    const rows = events.filter(isNew).map(map).filter(row => row !== null);
    let remaining = events;
    try {
      const sourceCheckedAt = new Date();
      await prisma.externalEvent.createMany({ data: rows.map(row => ({ ...row, sourceCheckedAt })), skipDuplicates: true });
      const stored = new Set(rows.map(row => row.sourceId));
      result.upserted += stored.size;
      remaining = events.filter(event => !stored.has(String(event.id)));
    } catch {
      console.error(`[Ingestion] ${source} bulk insert failed; storing listings one by one`);
    }
    for (let index = 0; index < remaining.length; index += WRITES_AT_ONCE) {
      await Promise.all(remaining.slice(index, index + WRITES_AT_ONCE).map(store));
    }
  } catch {
    result.errors++;
    console.error(`[Ingestion] ${source} fetch failed`);
  }
  return result;
}

export async function ingestConfiguredSources(
  params: IngestionParams, sources: { eventbrite?: string; ticketmaster?: string; local?: boolean },
) {
  const { eventbrite, ticketmaster, local } = sources;
  const { latitude, longitude, radiusMiles, daysAhead } = params;
  const results: IngestionResult[] = [];
  if (eventbrite) results.push(await ingest("eventbrite",
    () => fetchEventbriteEvents({ apiKey: eventbrite, latitude, longitude, radiusMiles, daysAhead }), mapEventbriteToExternalEvent));
  if (ticketmaster) results.push(await ingest("ticketmaster",
    () => fetchTicketmasterEvents({ apiKey: ticketmaster, ...params }), mapTicketmasterToExternalEvent));
  // Sources take turns at the database, but the feeds are small and slow to answer, so they load together.
  // shortcut: a show Ticketmaster lists only after its venue did stays twice; remove the older copy if that becomes common
  const ticketed = local ? await (await getPrisma()).externalEvent.findMany({
    where: { sourceName: "ticketmaster", startDateTime: { gte: new Date() } }, select: { title: true, startDateTime: true },
  }) : [];
  if (local) results.push(...await Promise.all(localEventFeeds.map(feed => ingest(feed.host,
    async () => withoutListedShows(await fetchLocalFeedEvents(feed, daysAhead), ticketed), event => mapLocalFeedEvent(event, feed)))));
  return results;
}
