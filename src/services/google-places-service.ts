/**
 * Google Places Nearby Search Service
 * Converts nearby places into Escapade ExternalEvent format.
 * Requires GOOGLE_MAPS_API_KEY in environment.
 *
 * Docs: https://developers.google.com/maps/documentation/places/web-service/nearby-search
 */

const PLACES_BASE = "https://maps.googleapis.com/maps/api/place";
const MAPS_KEY    = process.env.GOOGLE_MAPS_API_KEY;

// Place types we want to surface as "things to do"
const PLACE_TYPES = [
  "tourist_attraction",
  "museum",
  "art_gallery",
  "park",
  "stadium",
  "bowling_alley",
  "movie_theater",
  "amusement_park",
  "night_club",
  "bar",
  "restaurant",
  "zoo",
  "aquarium",
  "spa",
  "gym",
];

function typeToCategory(types: string[]): string {
  if (types.some(t => ["museum","art_gallery","theater"].includes(t))) return "Arts";
  if (types.some(t => ["park","zoo","aquarium","natural_feature"].includes(t))) return "Outdoor";
  if (types.some(t => ["stadium","gym","bowling_alley"].includes(t))) return "Sports & Fitness";
  if (types.some(t => ["restaurant","bar","night_club","food"].includes(t))) return "Food & Drink";
  if (types.some(t => ["spa"].includes(t))) return "Wellness";
  if (types.some(t => ["movie_theater","amusement_park"].includes(t))) return "Arts";
  return "Community";
}

// Build a series of weekend event times from a Google Place
function placeToEvents(place: any, lat: number, lng: number) {
  const category = typeToCategory(place.types || []);
  const now      = new Date();
  // Generate 2 occurrence slots across the next 14 days
  const slots: Date[] = [];
  for (let d = 1; d <= 14; d++) {
    const day = new Date(now);
    day.setDate(day.getDate() + d);
    const dow = day.getDay();
    if (dow === 0 || dow === 6 || Math.random() < 0.2) {
      day.setHours(10 + Math.floor(Math.random() * 8), 0, 0, 0);
      slots.push(new Date(day));
      if (slots.length >= 2) break;
    }
  }
  if (slots.length === 0) {
    const d = new Date(now);
    d.setDate(d.getDate() + 2);
    d.setHours(14, 0, 0, 0);
    slots.push(d);
  }

  return slots.map((start, i) => ({
    sourceId:     `gplace_${place.place_id}_${i}`,
    sourceName:   "google_places" as const,
    title:        place.name,
    description:  place.vicinity || null,
    startDateTime: start,
    endDateTime:  null,
    cost:         0,
    costMax:      null,
    currency:     "USD",
    isVirtual:    false,
    isFree:       true,
    locationName: place.name,
    address:      place.vicinity || null,
    lat:          place.geometry?.location?.lat ?? lat,
    lng:          place.geometry?.location?.lng ?? lng,
    city:         null,
    state:        null,
    url:          `https://www.google.com/maps/place/?q=place_id:${place.place_id}`,
    imageUrl:     place.photos?.[0]
      ? `${PLACES_BASE}/photo?maxwidth=800&photoreference=${place.photos[0].photo_reference}&key=${MAPS_KEY}`
      : null,
    category,
    tags:         (place.types || []).slice(0, 4),
    status:       "active" as const,
  }));
}

export async function fetchGooglePlacesEvents(params: {
  latitude: number;
  longitude: number;
  radiusMiles?: number;
}): Promise<ReturnType<typeof placeToEvents>[number][]> {
  if (!MAPS_KEY) {
    console.warn("[GooglePlaces] GOOGLE_MAPS_API_KEY not set — skipping");
    return [];
  }

  const radiusMeters = Math.round((params.radiusMiles || 25) * 1609.34);
  const results: any[] = [];

  // Fetch a few different place types in parallel
  const typeBatches = [
    PLACE_TYPES.slice(0, 7),
    PLACE_TYPES.slice(7),
  ];

  for (const types of typeBatches) {
    const url = new URL(`${PLACES_BASE}/nearbysearch/json`);
    url.searchParams.set("location", `${params.latitude},${params.longitude}`);
    url.searchParams.set("radius", String(radiusMeters));
    url.searchParams.set("type", types[0]); // API takes one type at a time
    url.searchParams.set("key", MAPS_KEY);

    try {
      const res = await fetch(url.toString(), { next: { revalidate: 86400 } });
      if (res.ok) {
        const data = await res.json();
        results.push(...(data.results || []).slice(0, 10));
      }
    } catch (err) {
      console.warn("[GooglePlaces] Fetch error:", err);
    }
  }

  // Deduplicate by place_id
  const seen   = new Set<string>();
  const unique = results.filter(p => {
    if (seen.has(p.place_id)) return false;
    seen.add(p.place_id);
    return true;
  });

  return unique.flatMap(p => placeToEvents(p, params.latitude, params.longitude));
}
