export type Coordinates = { lat: number; lng: number };

export const DEFAULT_CATALOG_CENTER: Coordinates = { lat: 42.3314, lng: -83.0458 };

export function readProfileCoordinates(profile: { lat?: unknown; lng?: unknown } | null | undefined): Coordinates | null {
  const lat = profile?.lat;
  const lng = profile?.lng;
  if (typeof lat !== "number" || !Number.isFinite(lat) || Math.abs(lat) > 90 ||
      typeof lng !== "number" || !Number.isFinite(lng) || Math.abs(lng) > 180) return null;
  return { lat, lng };
}
