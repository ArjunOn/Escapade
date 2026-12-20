import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/db-utils";
import { findPlace } from "@/lib/place-search";
import { ingestConfiguredSources } from "./event-ingestion";

// shortcut: all visitors share these limits, which keep the catalog under about half of the free 500 MB database;
// remove past listings or raise the limits when cities stop filling in
const NEW_LISTINGS_PER_DAY = 10_000;
const STORED_LISTINGS = 150_000;

/** Adds Ticketmaster's next 30 days around a place, at most once a day per place. Null means there is no such place. */
export function importPlaceEvents(id: number, ticketmaster: string) {
  return unstable_cache(async () => {
    const place = await findPlace(id);
    if (!place) return null;
    const stored = await prisma.externalEvent.count();
    const added = await prisma.externalEvent.count({
      where: { sourceName: "ticketmaster", createdAt: { gte: new Date(Date.now() - 86_400_000) } },
    });
    if (stored >= STORED_LISTINGS || added >= NEW_LISTINGS_PER_DAY) throw new Error("Listing limit reached");
    const [result] = await ingestConfiguredSources({
      city: place.label, latitude: place.lat, longitude: place.lng, radiusMiles: 50, daysAhead: 30,
      // The search stops at 1,000 listings, and big cities have more: take the best known, not just this week's.
      countryCode: null, sort: "relevance,desc",
    }, { ticketmaster });
    // A thrown error is not cached, so the next visitor tries again.
    if (result.errors && !result.upserted) throw new Error("Place import failed");
    return { found: result.upserted };
  }, ["place-events", String(id)], { revalidate: 86_400 })();
}
