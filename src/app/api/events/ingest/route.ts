import { NextRequest, NextResponse } from "next/server";
import { canIngestEvents } from "@/lib/event-ingestion-policy";
import { ingestAllSources } from "@/services/event-ingestion";

const DEFAULT_PARAMS = {
  lat: 42.3314, lng: -83.0458, city: "Detroit", radiusMiles: 30, daysAhead: 14,
};

// POST accepts an operator-triggered refresh.
export async function POST(request: NextRequest) {
  if (!canIngestEvents(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const body = await request.json().catch(() => ({}));
    const { lat, lng, city, radiusMiles, daysAhead } = { ...DEFAULT_PARAMS, ...body };
    const results = await ingestAllSources({ latitude: lat, longitude: lng, city, radiusMiles, daysAhead });
    return NextResponse.json({ success: true, results, total: results.reduce((s, r) => s + r.upserted, 0) });
  } catch (error) {
    console.error("[API/events/ingest] POST Error:", error);
    return NextResponse.json({ error: "Event ingestion failed" }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  if (!canIngestEvents(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const results = await ingestAllSources(DEFAULT_PARAMS);
    return NextResponse.json({ success: true, results, total: results.reduce((s, r) => s + r.upserted, 0) });
  } catch (error) {
    console.error("[API/events/ingest] GET Error:", error);
    return NextResponse.json({ error: "Event ingestion failed" }, { status: 500 });
  }
}

