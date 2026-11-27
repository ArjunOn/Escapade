import { timingSafeEqual } from 'node:crypto';

const defaults = { lat: 42.3314, lng: -83.0458, city: "Detroit", radiusMiles: 30, daysAhead: 14 };

export function parseEventIngestionInput(body: unknown) {
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      Object.keys(body).some(key => !Object.hasOwn(defaults, key))) return null;
  const { lat, lng, city, radiusMiles, daysAhead } = { ...defaults, ...body };
  if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180 ||
      typeof city !== "string" || !city.trim() || city.trim().length > 120 ||
      !Number.isInteger(radiusMiles) || radiusMiles < 1 || radiusMiles > 100 ||
      !Number.isInteger(daysAhead) || daysAhead < 1 || daysAhead > 90) return null;
  return { latitude: lat, longitude: lng, city: city.trim(), radiusMiles, daysAhead };
}

export function canIngestEvents(authorization: string | null, secret: string | undefined): boolean {
  if (!secret || !authorization?.startsWith('Bearer ')) return false;
  const provided = Buffer.from(authorization.slice('Bearer '.length));
  const expected = Buffer.from(secret);
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}
