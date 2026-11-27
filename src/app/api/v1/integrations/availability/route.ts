import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { availabilityGrantId, parseAvailabilityUtc, readConsumerPsAiaAvailability } from "@/lib/ps-aia-availability";
import { authenticateAvailabilityConsumer } from "@/lib/ps-aia-consumer-auth";
import { consumeAvailabilityQuota } from "@/lib/ps-aia-consumer-quota";

const headers = { "Cache-Control": "private, no-store" };
const respond = (body: object, status: number) => NextResponse.json(body, { status, headers });

export async function POST(request: Request) {
  try {
    if (process.env.ESCAPADE_AVAILABILITY_TRANSPORT_ENABLED !== "true") {
      return respond({ code: "integration_unavailable" }, 404);
    }
    const consumer = authenticateAvailabilityConsumer(request.headers, process.env);
    if (!consumer) return respond({ code: "unauthorized_consumer" }, 401);
    if (!await consumeAvailabilityQuota(db, consumer)) {
      return NextResponse.json({ code: "consumer_rate_limited" }, { status: 429, headers: { ...headers, "Retry-After": "60" } });
    }
    const input = await request.json().catch(() => null);
    const from = parseAvailabilityUtc(input?.from);
    const to = parseAvailabilityUtc(input?.to);
    if (typeof input?.grantId !== "string" || !availabilityGrantId.test(input.grantId) ||
        !from || !to || from >= to) return respond({ code: "invalid_request" }, 400);
    const result = await readConsumerPsAiaAvailability(db, consumer, input.grantId, { from, to });
    return result ? respond(result, 200) : respond({ code: "grant_unavailable" }, 404);
  } catch {
    return respond({ code: "availability_unavailable" }, 500);
  }
}
