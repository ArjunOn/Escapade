/**
 * Ticketmaster Discovery API Service
 * Docs: https://developer.ticketmaster.com/products-and-docs/apis/discovery-api/v2/
 */

import { parseProviderEventTimes } from "../lib/provider-event-time.ts";
import { catalogCategory } from "../lib/catalog-category.ts";
import { amountInputToMinor } from "../lib/budget-display.ts";

const BASE_URL = "https://app.ticketmaster.com/discovery/v2";
const PAGE_SIZE = 200;
const MAX_PAGES = 5; // Ticketmaster serves at most 1,000 results per search
const notAnEvent = /\bsuite rentals?\b/i;

export interface TicketmasterEvent {
  id: string;
  name: string;
  url: string;
  dates: {
    start: { dateTime?: string; localDate: string; localTime?: string };
    end?: { dateTime?: string };
    status: { code: string };
  };
  images: Array<{ url: string; ratio: string; width: number }>;
  _embedded?: {
    venues?: Array<{
      name: string;
      address?: { line1?: string };
      city?: { name: string };
      state?: { stateCode: string };
      location?: { latitude: string; longitude: string };
      parkingDetail?: string;
      generalInfo?: { generalRule?: string; childRule?: string };
    }>;
    attractions?: Array<{ name?: string }>;
  };
  classifications?: Array<{
    segment?: { name: string };
    genre?: { name: string };
    subGenre?: { name: string };
  }>;
  priceRanges?: Array<{
    type: string;
    currency: string;
    min: number;
    max: number;
  }>;
  info?: string;
  pleaseNote?: string;
  ticketLimit?: { info?: string };
  ageRestrictions?: { ageRuleDescription?: string; legalAgeEnforced?: boolean };
  doorsTimes?: { localTime?: string };
}

export async function fetchTicketmasterEvents(params: {
  apiKey: string,
  city?: string;
  latitude?: number;
  longitude?: number;
  radiusMiles?: number;
  daysAhead?: number;
  countryCode?: string | null;
  sort?: string;
}): Promise<TicketmasterEvent[]> {
  const { apiKey, city, latitude, longitude, radiusMiles = 25, daysAhead = 14, countryCode = "US", sort = "date,asc" } = params;

  const startDate = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  const endDate = new Date();
  endDate.setDate(endDate.getDate() + daysAhead);
  const endDateStr = endDate.toISOString().replace(/\.\d{3}Z$/, "Z");

  const queryParams: Record<string, string> = {
    apikey: apiKey,
    startDateTime: startDate,
    endDateTime: endDateStr,
    size: String(PAGE_SIZE),
    sort,
  };
  if (countryCode) queryParams.countryCode = countryCode;

  if (latitude !== undefined && longitude !== undefined) {
    queryParams.latlong = `${latitude},${longitude}`;
    queryParams.radius = radiusMiles.toString();
    queryParams.unit = "miles";
  } else if (city) {
    queryParams.city = city;
  }

  const events: TicketmasterEvent[] = [];
  let pages = 1;
  for (let page = 0; page < Math.min(pages, MAX_PAGES); page++) {
    const url = `${BASE_URL}/events.json?${new URLSearchParams({ ...queryParams, page: String(page) })}`;
    const response = await fetch(url, {
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error("Ticketmaster returned an unsuccessful response");
    const data = await response.json();
    events.push(...(data._embedded?.events || []));
    pages = Number(data.page?.totalPages) || 1;
  }
  return events.filter(event => !notAnEvent.test(event.name));
}

/** Most listings have no `info`, so the description also gathers the facts Ticketmaster sends separately. */
function describe(event: TicketmasterEvent) {
  const venue = event._embedded?.venues?.[0];
  const { segment, genre, subGenre } = event.classifications?.[0] ?? {};
  const kind = new Set([segment?.name, genre?.name, subGenre?.name]
    .filter(name => name && !/^(undefined|other|miscellaneous)$/i.test(name)));
  const lineup = (event._embedded?.attractions ?? []).map(attraction => attraction.name).filter(Boolean);
  const [, hour, minute] = event.doorsTimes?.localTime?.match(/^(\d\d):(\d\d)/) ?? [];
  const age = event.ageRestrictions;
  const facts = [
    ["", event.info],
    ["Line-up: ", lineup.join(", ")],
    ["Type: ", [...kind].join(" · ")],
    ["Doors open: ", hour && `${Number(hour) % 12 || 12}:${minute} ${Number(hour) < 12 ? "AM" : "PM"}`],
    ["Ages: ", age?.ageRuleDescription || (age?.legalAgeEnforced && "Legal age is enforced.")],
    ["Tickets: ", event.ticketLimit?.info],
    ["Please note: ", event.pleaseNote !== event.info && event.pleaseNote],
    ["Parking: ", venue?.parkingDetail],
    ["Venue rules: ", venue?.generalInfo?.generalRule],
    ["Children: ", venue?.generalInfo?.childRule],
  ];
  return facts.filter(([, text]) => typeof text === "string" && text.trim())
    .map(([label, text]) => label + String(text).trim()).join("\n\n").slice(0, 2000) || null;
}

export function mapTicketmasterToExternalEvent(event: TicketmasterEvent) {
  const times = parseProviderEventTimes(event.dates?.start?.dateTime, event.dates?.end?.dateTime);
  if (!times) return null;
  const venue = event._embedded?.venues?.[0];
  const price = event.priceRanges?.[0];
  const costMinor = price ? amountInputToMinor(String(price.min), price.currency) : null;
  const costMaxMinor = price ? amountInputToMinor(String(price.max), price.currency) : null;
  const priced = Boolean(price && costMinor !== null && costMaxMinor !== null &&
    BigInt(costMinor) <= BigInt(costMaxMinor));
  const classification = event.classifications?.[0];
  const bestImage = event.images?.find(i => i.ratio === "16_9" && i.width > 500)
    || event.images?.[0];

  const genre = classification?.genre?.name;
  const segment = classification?.segment?.name;
  const tags = [segment, genre].filter(Boolean) as string[];

  const isCancelled = event.dates.status.code === "cancelled"
    || event.dates.status.code === "offsale";

  return {
    sourceId: event.id,
    sourceName: "ticketmaster" as const,
    title: event.name,
    description: describe(event),
    ...times,
    costMinor: BigInt(priced ? costMinor! : "0"),
    costMaxMinor: priced ? BigInt(costMaxMinor!) : null,
    currency: priced ? price.currency : "USD",
    isVirtual: false,
    isFree: Boolean(priced && costMaxMinor === "0"),
    locationName: venue?.name || null,
    address: venue?.address?.line1 || null,
    lat: venue?.location?.latitude ? parseFloat(venue.location.latitude) : null,
    lng: venue?.location?.longitude ? parseFloat(venue.location.longitude) : null,
    city: venue?.city?.name || null,
    state: venue?.state?.stateCode || null,
    url: event.url,
    imageUrl: bestImage?.url || null,
    category: catalogCategory([segment, genre, event.name]),
    tags,
    status: isCancelled ? "cancelled" : "active",
  };
}
