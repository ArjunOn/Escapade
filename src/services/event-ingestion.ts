/**
 * Event Ingestion Service
 * Orchestrates fetching from all sources and upserting into DB.
 */

import { fetchEventbriteEvents, mapEventbriteToExternalEvent } from "./eventbrite-service";
import { fetchTicketmasterEvents, mapTicketmasterToExternalEvent } from "./ticketmaster-service";
import { invalidateProviderEventCheck } from "../lib/provider-event-verification";

// We use a dynamic import for Prisma to avoid edge runtime issues
async function getPrisma() {
  const { default: prisma } = await import("@/lib/db-utils");
  return prisma;
}

export interface IngestionParams {
  city?: string;
  latitude?: number;
  longitude?: number;
  radiusMiles?: number;
  daysAhead?: number;
}

export interface IngestionResult {
  source: string;
  fetched: number;
  upserted: number;
  errors: number;
}

async function ingestEventbriteEvents(params: IngestionParams, apiKey: string): Promise<IngestionResult> {
  const result: IngestionResult = { source: "eventbrite", fetched: 0, upserted: 0, errors: 0 };

  if (params.latitude === undefined || params.longitude === undefined) {
    console.warn("[Ingestion] Eventbrite requires lat/lng");
    return result;
  }

  try {
    const events = await fetchEventbriteEvents({
      apiKey,
      latitude: params.latitude,
      longitude: params.longitude,
      radiusMiles: params.radiusMiles,
      daysAhead: params.daysAhead,
    });

    result.fetched = events.length;
    const prisma = await getPrisma();

    for (const event of events) {
      try {
        const catalogEvent = mapEventbriteToExternalEvent(event);
        if (!catalogEvent) {
          await invalidateProviderEventCheck(prisma, "eventbrite", event.id);
          result.errors++;
          continue;
        }
        const mapped = { ...catalogEvent, sourceCheckedAt: new Date() };
        await prisma.externalEvent.upsert({
          where: { sourceId_sourceName: { sourceId: mapped.sourceId, sourceName: mapped.sourceName } },
          create: mapped,
          update: mapped,
        });
        result.upserted++;
      } catch {
        result.errors++;
        console.error("[Ingestion] Eventbrite catalog update failed");
      }
    }
  } catch {
    result.errors++;
    console.error("[Ingestion] Eventbrite fetch failed");
  }

  return result;
}

async function ingestTicketmasterEvents(params: IngestionParams, apiKey: string): Promise<IngestionResult> {
  const result: IngestionResult = { source: "ticketmaster", fetched: 0, upserted: 0, errors: 0 };

  try {
    const events = await fetchTicketmasterEvents({
      apiKey,
      city: params.city,
      latitude: params.latitude,
      longitude: params.longitude,
      radiusMiles: params.radiusMiles,
      daysAhead: params.daysAhead,
    });

    result.fetched = events.length;
    const prisma = await getPrisma();

    for (const event of events) {
      try {
        const catalogEvent = mapTicketmasterToExternalEvent(event);
        if (!catalogEvent) {
          await invalidateProviderEventCheck(prisma, "ticketmaster", event.id);
          result.errors++;
          continue;
        }
        const mapped = { ...catalogEvent, sourceCheckedAt: new Date() };
        await prisma.externalEvent.upsert({
          where: { sourceId_sourceName: { sourceId: mapped.sourceId, sourceName: mapped.sourceName } },
          create: mapped,
          update: mapped,
        });
        result.upserted++;
      } catch {
        result.errors++;
        console.error("[Ingestion] Ticketmaster catalog update failed");
      }
    }
  } catch {
    result.errors++;
    console.error("[Ingestion] Ticketmaster fetch failed");
  }

  return result;
}

export function ingestConfiguredSources(params: IngestionParams, keys: { eventbrite?: string; ticketmaster?: string }) {
  const requests: Promise<IngestionResult>[] = [];
  if (keys.eventbrite) requests.push(ingestEventbriteEvents(params, keys.eventbrite));
  if (keys.ticketmaster) requests.push(ingestTicketmasterEvents(params, keys.ticketmaster));
  return Promise.all(requests);
}
