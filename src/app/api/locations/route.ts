import { NextRequest, NextResponse } from "next/server";
import { readBoundedJson } from "@/lib/bounded-json";
import { configuredEventIngestion } from "@/lib/event-ingestion-policy";
import { isPlaceId, searchPlaces } from "@/lib/place-search";
import { importPlaceEvents } from "@/services/place-events";

export const maxDuration = 120;

const headers = { "Cache-Control": "private, no-store" };

/** Cities matching what a visitor typed. */
export async function GET(request: NextRequest) {
  const text = request.nextUrl.searchParams.get("q")?.trim() ?? "";
  if (text.length < 2 || text.length > 100) {
    return NextResponse.json({ error: "Invalid location search" }, { status: 400, headers });
  }
  try {
    return NextResponse.json({ places: await searchPlaces(text) }, { headers });
  } catch {
    return NextResponse.json({ error: "Location search is unavailable" }, { status: 502, headers });
  }
}

/** Brings in events around a city. Takes only its id, so callers cannot choose arbitrary coordinates. */
export async function POST(request: NextRequest) {
  const payload = request.body ? await readBoundedJson(request.body, 1024) : null;
  if (payload?.outcome === "too_large") return NextResponse.json({ error: "Request too large" }, { status: 413, headers });
  const body = payload?.outcome === "ready" ? payload.body as { id?: unknown } | null : null;
  if (!isPlaceId(body?.id)) return NextResponse.json({ error: "Invalid location" }, { status: 400, headers });
  const ticketmaster = configuredEventIngestion(process.env)?.ticketmaster;
  if (!ticketmaster) return NextResponse.json({ error: "Event import is unavailable" }, { status: 503, headers });
  try {
    const result = await importPlaceEvents(body.id, ticketmaster);
    return result ? NextResponse.json(result, { headers })
      : NextResponse.json({ error: "Unknown location" }, { status: 404, headers });
  } catch {
    console.error("[Locations] import failed");
    return NextResponse.json({ error: "Event import failed" }, { status: 502, headers });
  }
}
