/** Set at build time from the server's Google key, so nothing about places shows without one. */
export const placesEnabled = process.env.NEXT_PUBLIC_ESCAPADE_PLACES_ENABLED === "true";

export type NearbyPlace = {
  id: string; name: string; type: string; address: string; mapsUrl: string; website: string | null; phone: string;
  rating: number | null; ratingCount: number; price: string; openNow: boolean | null; hours: string[];
  summary: string; features: string[]; miles: number | null; sources: { name: string; url: string | null }[];
};
export type PlaceSearch = { query: string; lat: number; lng: number; atVenue: boolean };

/** Looks up places for the signed-in person. Returns the places, or a sentence saying why there are none. */
export async function findPlacesNearby(search: PlaceSearch, signal?: AbortSignal): Promise<NearbyPlace[] | string> {
  const response = await fetch("/api/v1/places", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(search), signal,
  });
  if (response.ok) return (await response.json()).places;
  if (response.status === 401) return "Sign in to look up places.";
  if (response.status === 429) return "Today's place searches are used up. They start again at midnight Pacific time.";
  return "Google Maps isn't answering right now. Try again in a minute.";
}
