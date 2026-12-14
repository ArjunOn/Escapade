/**
 * Event Ingestion Service
 * Orchestrates fetching from all sources and upserting into DB.
 * Sources: Ticketmaster, Eventbrite, Google Places (if key set)
 */

import { fetchEventbriteEvents, mapEventbriteToExternalEvent } from "./eventbrite-service";
import { fetchTicketmasterEvents, mapTicketmasterToExternalEvent } from "./ticketmaster-service";
import { fetchGooglePlacesEvents } from "./google-places-service";

async function getPrisma() {
  const mod = await import("@/lib/db-utils");
  return mod.prisma ?? mod.default;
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

export async function ingestEventbriteEvents(params: IngestionParams): Promise<IngestionResult> {
  const result: IngestionResult = { source: "eventbrite", fetched: 0, upserted: 0, errors: 0 };
  if (!params.latitude || !params.longitude) return result;
  try {
    const events = await fetchEventbriteEvents({
      latitude: params.latitude, longitude: params.longitude,
      radiusMiles: params.radiusMiles, daysAhead: params.daysAhead,
    });
    result.fetched = events.length;
    const prisma = await getPrisma();
    for (const event of events) {
      try {
        const mapped = mapEventbriteToExternalEvent(event);
        await prisma.externalEvent.upsert({
          where: { sourceId_sourceName: { sourceId: mapped.sourceId, sourceName: mapped.sourceName } },
          create: mapped,
          update: { title: mapped.title, cost: mapped.cost, costMax: mapped.costMax, isFree: mapped.isFree, status: mapped.status, imageUrl: mapped.imageUrl, startDateTime: mapped.startDateTime, endDateTime: mapped.endDateTime, updatedAt: new Date() },
        });
        result.upserted++;
      } catch (err) { result.errors++; console.error("[Ingestion] Eventbrite upsert error:", err); }
    }
  } catch (err) { console.error("[Ingestion] Eventbrite fetch error:", err); }
  return result;
}

export async function ingestTicketmasterEvents(params: IngestionParams): Promise<IngestionResult> {
  const result: IngestionResult = { source: "ticketmaster", fetched: 0, upserted: 0, errors: 0 };
  try {
    const events = await fetchTicketmasterEvents({
      city: params.city, latitude: params.latitude, longitude: params.longitude,
      radiusMiles: params.radiusMiles, daysAhead: params.daysAhead,
    });
    result.fetched = events.length;
    const prisma = await getPrisma();
    for (const event of events) {
      try {
        const mapped = mapTicketmasterToExternalEvent(event);
        await prisma.externalEvent.upsert({
          where: { sourceId_sourceName: { sourceId: mapped.sourceId, sourceName: mapped.sourceName } },
          create: mapped,
          update: { title: mapped.title, cost: mapped.cost, costMax: mapped.costMax, isFree: mapped.isFree, status: mapped.status, imageUrl: mapped.imageUrl, startDateTime: mapped.startDateTime, endDateTime: mapped.endDateTime, updatedAt: new Date() },
        });
        result.upserted++;
      } catch (err) { result.errors++; console.error("[Ingestion] Ticketmaster upsert error:", err); }
    }
  } catch (err) { console.error("[Ingestion] Ticketmaster fetch error:", err); }
  return result;
}

export async function ingestGooglePlacesEvents(params: IngestionParams): Promise<IngestionResult> {
  const result: IngestionResult = { source: "google_places", fetched: 0, upserted: 0, errors: 0 };
  if (!params.latitude || !params.longitude) return result;
  try {
    const events = await fetchGooglePlacesEvents({
      latitude: params.latitude, longitude: params.longitude, radiusMiles: params.radiusMiles,
    });
    result.fetched = events.length;
    const prisma = await getPrisma();
    for (const event of events) {
      try {
        await prisma.externalEvent.upsert({
          where: { sourceId_sourceName: { sourceId: event.sourceId, sourceName: event.sourceName } },
          create: event,
          update: { title: event.title, status: event.status, updatedAt: new Date() },
        });
        result.upserted++;
      } catch (err) { result.errors++; console.error("[Ingestion] Google Places upsert error:", err); }
    }
  } catch (err) { console.error("[Ingestion] Google Places fetch error:", err); }
  return result;
}

export async function ingestAllSources(params: IngestionParams): Promise<IngestionResult[]> {
  console.log("[Ingestion] Starting for params:", params);
  const [eb, tm, gp] = await Promise.all([
    ingestEventbriteEvents(params),
    ingestTicketmasterEvents(params),
    ingestGooglePlacesEvents(params),
  ]);
  const results = [eb, tm, gp];
  console.log("[Ingestion] Complete:", results);
  return results;
}
