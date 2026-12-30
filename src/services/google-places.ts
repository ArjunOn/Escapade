import { safeEventUrl } from "../lib/event-source.ts";
import type { NearbyPlace, PlaceSearch } from "../lib/nearby-places.ts";
import { haversineMiles } from "../lib/recommendation-engine.ts";

type GooglePlace = {
  id?: string; displayName?: { text?: string }; primaryTypeDisplayName?: { text?: string }; formattedAddress?: string;
  location?: { latitude?: number; longitude?: number }; googleMapsUri?: string; websiteUri?: string; nationalPhoneNumber?: string;
  rating?: number; userRatingCount?: number; priceLevel?: string; businessStatus?: string;
  priceRange?: { startPrice?: Money; endPrice?: Money };
  currentOpeningHours?: { openNow?: boolean; weekdayDescriptions?: string[] };
  editorialSummary?: { text?: string }; reservable?: boolean; outdoorSeating?: boolean; servesVegetarianFood?: boolean; goodForChildren?: boolean;
  attributions?: { provider?: string; providerUri?: string }[];
};
type Money = { currencyCode?: string; units?: string };

// Every field here is billed as one "Text Search Enterprise + Atmosphere" request, free for 1,000 a month.
const FIELDS = ["id", "displayName", "primaryTypeDisplayName", "formattedAddress", "location", "googleMapsUri", "websiteUri",
  "nationalPhoneNumber", "rating", "userRatingCount", "priceLevel", "priceRange", "businessStatus", "currentOpeningHours.openNow",
  "currentOpeningHours.weekdayDescriptions", "editorialSummary", "reservable", "outdoorSeating", "servesVegetarianFood",
  "goodForChildren", "attributions"].map(field => "places." + field).join(",");
const PRICE_LEVELS: Record<string, string> = {
  PRICE_LEVEL_FREE: "Free", PRICE_LEVEL_INEXPENSIVE: "$", PRICE_LEVEL_MODERATE: "$$",
  PRICE_LEVEL_EXPENSIVE: "$$$", PRICE_LEVEL_VERY_EXPENSIVE: "$$$$",
};

function price({ priceRange, priceLevel }: GooglePlace) {
  const { startPrice: from, endPrice: to } = priceRange ?? {};
  if (!from?.units || !/^[A-Z]{3}$/.test(from.currencyCode ?? "")) return PRICE_LEVELS[priceLevel ?? ""] ?? "";
  const money = new Intl.NumberFormat("en-US", { style: "currency", currency: from.currencyCode, maximumFractionDigits: 0 });
  return to?.units ? `${money.format(Number(from.units))}–${money.format(Number(to.units))}` : `${money.format(Number(from.units))}+`;
}

function toPlace(place: GooglePlace, near: PlaceSearch): NearbyPlace | null {
  const mapsUrl = safeEventUrl(place.googleMapsUri);
  if (!place.id || !place.displayName?.text || !mapsUrl || (place.businessStatus && place.businessStatus !== "OPERATIONAL")) return null;
  const { latitude, longitude } = place.location ?? {};
  return {
    id: place.id, name: place.displayName.text, type: place.primaryTypeDisplayName?.text ?? "", address: place.formattedAddress ?? "",
    mapsUrl, website: safeEventUrl(place.websiteUri), phone: place.nationalPhoneNumber ?? "",
    rating: place.rating ?? null, ratingCount: place.userRatingCount ?? 0, price: price(place),
    openNow: place.currentOpeningHours?.openNow ?? null, hours: place.currentOpeningHours?.weekdayDescriptions ?? [],
    summary: place.editorialSummary?.text ?? "",
    features: [place.reservable && "Takes reservations", place.outdoorSeating && "Outdoor seating",
      place.servesVegetarianFood && "Vegetarian options", place.goodForChildren && "Good for kids"].filter(feature => typeof feature === "string"),
    miles: latitude === undefined || longitude === undefined ? null : haversineMiles(near.lat, near.lng, latitude, longitude),
    sources: (place.attributions ?? []).flatMap(({ provider, providerUri }) => provider ? [{ name: provider, url: safeEventUrl(providerUri) }] : []),
  };
}

/** Live places from Google. Its terms forbid keeping them, so nothing here is cached or stored. */
export async function searchGooglePlaces(search: PlaceSearch, apiKey: string): Promise<NearbyPlace[]> {
  const response = await fetch("https://places.googleapis.com/v1/places:searchText", {
    method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8_000),
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": apiKey, "X-Goog-FieldMask": FIELDS },
    body: JSON.stringify({
      textQuery: search.query, languageCode: "en", pageSize: 20, openNow: /\bopen now\b/i.test(search.query),
      locationBias: { circle: { center: { latitude: search.lat, longitude: search.lng }, radius: search.atVenue ? 1_500 : 15_000 } },
    }),
  });
  if (!response.ok) throw new Error("Google Places returned " + response.status);
  const { places = [] }: { places?: GooglePlace[] } = await response.json();
  return places.map(place => toPlace(place, search)).filter(place => place !== null);
}
