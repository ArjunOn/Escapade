import { NextRequest, NextResponse } from "next/server";
import { canIngestEvents, configuredEventIngestion, parseEventIngestionInput } from "@/lib/event-ingestion-policy";
import { ingestConfiguredSources } from "@/services/event-ingestion";

const headers = { "Cache-Control": "no-store" };

// POST accepts an operator-triggered refresh.
export async function POST(request: NextRequest) {
  if (!canIngestEvents(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers });
  }
  const params = parseEventIngestionInput(request.body ? await request.json().catch(() => null) : {});
  if (!params) return NextResponse.json({ error: "Invalid ingestion parameters" }, { status: 400, headers });
  const keys = configuredEventIngestion(process.env);
  if (!keys) return NextResponse.json({ error: "Event ingestion unavailable" }, { status: 503, headers });
  try {
    const results = await ingestConfiguredSources(params, keys);
    return NextResponse.json({ success: true, results, total: results.reduce((s, r) => s + r.upserted, 0) }, { headers });
  } catch {
    return NextResponse.json({ error: "Event ingestion failed" }, { status: 500, headers });
  }
}

