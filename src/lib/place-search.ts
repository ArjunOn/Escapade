import { readProfileCoordinates } from "./catalog-location.ts";

/** A city the geocoder knows. `id` is its GeoNames id, so the server can look it up again itself. */
export type Place = { id: number; label: string; lat: number; lng: number; timeZone: string };

const BASE_URL = "https://geocoding-api.open-meteo.com/v1";

export function isTimeZone(value: unknown): value is string {
  if (typeof value !== "string" || !value) return false;
  try { return Boolean(new Intl.DateTimeFormat("en-US", { timeZone: value })); } catch { return false; }
}

export function isPlaceId(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) > 0;
}

/** Reads a place saved in this browser tab, or null when it is missing or damaged. */
export function readStoredPlace(text: string | null): Place | null {
  try {
    const value = JSON.parse(text ?? "null");
    const coordinates = readProfileCoordinates(value);
    return coordinates && isPlaceId(value.id) && typeof value.label === "string" && isTimeZone(value.timeZone)
      ? { id: value.id, label: value.label.slice(0, 200), ...coordinates, timeZone: value.timeZone } : null;
  } catch { return null; }
}

type Result = {
  id?: number; name?: string; latitude?: number; longitude?: number; timezone?: string;
  feature_code?: string; country_code?: string; country?: string; admin1?: string;
};

function toPlace(result: Result): Place | null {
  const coordinates = readProfileCoordinates({ lat: result.latitude, lng: result.longitude });
  // PPL codes are cities, towns and neighbourhoods; the rest are airports, parks and lakes.
  if (!coordinates || !isPlaceId(result.id) || !result.name || !isTimeZone(result.timezone) ||
      !result.feature_code?.startsWith("PPL")) return null;
  const country = result.country_code === "US" ? null : result.country;
  const label = [...new Set([result.name, result.admin1, country].filter(Boolean))].join(", ");
  return { id: result.id, label, ...coordinates, timeZone: result.timezone };
}

async function geocode(path: string) {
  const response = await fetch(BASE_URL + path, {
    redirect: "error", signal: AbortSignal.timeout(8_000), next: { revalidate: 7 * 86_400 },
  } as RequestInit);
  if (response.status === 400) return null;
  if (!response.ok) throw new Error("Place lookup returned an unsuccessful response");
  return response.json();
}

export async function searchPlaces(text: string): Promise<Place[]> {
  const find = async (name: string) => {
    const results: Result[] = (await geocode("/search?" + new URLSearchParams({ name, count: "10", language: "en" })))?.results ?? [];
    const places = results.map(toPlace).filter(place => place !== null);
    return places.filter((place, index) => places.findIndex(other => other.label === place.label) === index).slice(0, 5);
  };
  const places = await find(text);
  // The geocoder understands "Chicago, IL" but not "Chicago IL".
  const spaced = /^([^,]+?)\s+([a-z]{2})$/i.exec(text);
  return places.length || !spaced ? places : find(`${spaced[1]}, ${spaced[2]}`);
}

export async function findPlace(id: number): Promise<Place | null> {
  const result: Result | null = await geocode("/get?" + new URLSearchParams({ id: String(id) }));
  return result && toPlace(result);
}
