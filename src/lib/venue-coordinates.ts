export function parseVenueCoordinates(lat: unknown, lng: unknown) {
  if (lat == null && lng == null) return { lat: null, lng: null };
  if (typeof lat !== "number" || !Number.isFinite(lat) || Math.abs(lat) > 90 ||
      typeof lng !== "number" || !Number.isFinite(lng) || Math.abs(lng) > 180) return null;
  return { lat, lng };
}
