import type { NextRequest } from "next/server";
import { readBoundedJson } from "@/lib/bounded-json";
import { readProfileCoordinates } from "@/lib/catalog-location";
import { db } from "@/lib/db";
import { privateJson } from "@/lib/private-response";
import { consumeAvailabilityQuota } from "@/lib/ps-aia-consumer-quota";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { searchGooglePlaces } from "@/services/google-places";

export async function POST(request: NextRequest) {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  if (!apiKey) return privateJson({ error: "Place search is unavailable" }, { status: 503 });
  const { data: { user }, error } = await (await createServerSupabaseClient()).auth.getUser();
  if (error || !user) return privateJson({ error: "Unauthorized" }, { status: 401 });
  const payload = await readBoundedJson(request.body, 1024);
  if (payload.outcome === "too_large") return privateJson({ error: "Request too large" }, { status: 413 });
  const body = payload.outcome === "ready" ? payload.body as { query?: unknown; lat?: unknown; lng?: unknown; atVenue?: unknown } | null : null;
  const coordinates = readProfileCoordinates(body);
  const query = typeof body?.query === "string" ? body.query.trim() : "";
  if (!coordinates || query.length < 2 || query.length > 100) return privateJson({ error: "Invalid place search" }, { status: 400 });
  try {
    // shortcut: everyone shares 30 searches a day, which stays inside Google's free 1,000 a month; count per person when that runs out
    if (!await consumeAvailabilityQuota(db, "google-places", undefined, "day")) {
      return privateJson({ error: "Daily place searches used" }, { status: 429 });
    }
    return privateJson({ places: await searchGooglePlaces({ query, ...coordinates, atVenue: body?.atVenue === true }, apiKey) });
  } catch (failure) {
    console.error("[Places] search failed:", failure instanceof Error ? failure.message : "unknown");
    return privateJson({ error: "Place search failed" }, { status: 502 });
  }
}
