import { DEFAULT_CATALOG_CENTER, type Coordinates } from "./catalog-location.ts";

type PlannerLocationResult =
  | { ok: true; coordinates: Coordinates; source: "user coordinates" | "curated default region" }
  | { ok: false };

export function readPlannerLocation(input: unknown): PlannerLocationResult {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false };
  const body = input as Record<string, unknown>;
  const latKey = Object.hasOwn(body, "lat") ? "lat" : Object.hasOwn(body, "userLat") ? "userLat" : null;
  const lngKey = Object.hasOwn(body, "lng") ? "lng" : Object.hasOwn(body, "userLng") ? "userLng" : null;
  if (latKey === null && lngKey === null) {
    return { ok: true, coordinates: DEFAULT_CATALOG_CENTER, source: "curated default region" };
  }
  if (latKey === null || lngKey === null) return { ok: false };
  const lat = body[latKey];
  const lng = body[lngKey];
  if (typeof lat !== "number" || !Number.isFinite(lat) || Math.abs(lat) > 90 ||
      typeof lng !== "number" || !Number.isFinite(lng) || Math.abs(lng) > 180) return { ok: false };
  return { ok: true, coordinates: { lat, lng }, source: "user coordinates" };
}
