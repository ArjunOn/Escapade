import { NextRequest, NextResponse } from "next/server";
import { canIngestEvents, configuredEventIngestion, parseEventIngestionInput } from "@/lib/event-ingestion-policy";
import { readBoundedJson } from "@/lib/bounded-json";
import { ingestConfiguredSources } from "@/services/event-ingestion";

export const maxDuration = 300;

const headers = { "Cache-Control": "no-store" };

// POST accepts an operator-triggered refresh.
export async function POST(request: NextRequest) {
  if (!canIngestEvents(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers });
  }
  let body: unknown = {};
  if (request.body) {
    const payload = await readBoundedJson(request.body, 4096);
    if (payload.outcome === "too_large") return NextResponse.json({ error: "Request too large" }, { status: 413, headers });
    body = payload.outcome === "ready" ? payload.body : null;
  }
  const params = parseEventIngestionInput(body);
  if (!params) return NextResponse.json({ error: "Invalid ingestion parameters" }, { status: 400, headers });
  const sources = configuredEventIngestion(process.env);
  if (!sources) return NextResponse.json({ error: "Event ingestion unavailable" }, { status: 503, headers });
  try {
    const results = await ingestConfiguredSources(params, sources);
    return NextResponse.json({ success: true, results, total: results.reduce((s, r) => s + r.upserted, 0) }, { headers });
  } catch {
    return NextResponse.json({ error: "Event ingestion failed" }, { status: 500, headers });
  }
}

// Vercel Cron sends GET with "Authorization: Bearer $CRON_SECRET" and no body, so defaults apply.
export { POST as GET };
