import { NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { db } from "@/lib/db";
import { readBoundedJson } from "@/lib/bounded-json";
import { cancelInventoryReservation, confirmInventoryReservation, createInventoryHold, listOwnedReservations, releaseInventoryHold } from "@/lib/inventory-hold";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };
const idPattern = /^[A-Za-z0-9_-]{1,100}$/;

async function handle(request: Request) {
  if (process.env.ESCAPADE_RESERVATIONS_ENABLED !== "true") {
    return NextResponse.json({ code: "not_found" }, { status: 404, headers });
  }
  try {
    const client = await createServerSupabaseClient();
    const { data: { user }, error } = await client.auth.getUser();
    if (!user || error) return NextResponse.json({ code: "unauthorized" }, { status: 401, headers });
    if (request.headers.get("X-Escapade-Subject") !== user.id) {
      return NextResponse.json({ code: "session_changed" }, { status: 403, headers });
    }
    const actor = await resolveAppUser(db.user, user);
    const unavailable = () => NextResponse.json({ code: "reservation_unavailable" }, { status: 404, headers });
    const invalid = () => NextResponse.json({ code: "invalid_reservation_request" }, { status: 400, headers });
    if (!actor) return unavailable();
    if (request.method === "GET") {
      const after = new URL(request.url).searchParams.get("after");
      if (after !== null && !idPattern.test(after)) return invalid();
      const [page, eligible] = await Promise.all([
        listOwnedReservations(db, actor.id, after ?? undefined),
        db.user.findFirst({
          where: { id: actor.id, authUserId: user.id, marketplaceReservationAllowed: true, adultEligibilityVerified: true }, select: { id: true },
        }),
      ]);
      return NextResponse.json({ ...page, canHold: Boolean(eligible) }, { headers });
    }
    const payload = await readBoundedJson(request.body, 4096);
    if (payload.outcome === "too_large") return NextResponse.json({ code: "request_too_large" }, { status: 413, headers });
    const body = payload.outcome === "ready" ? payload.body : null;
    if (typeof body?.inventoryId !== "string" || !idPattern.test(body.inventoryId)) return invalid();

    if (request.method === "POST") {
      if (typeof body.operationId !== "string" || typeof body.quantity !== "number") return invalid();
      const result = await createInventoryHold(db, body.inventoryId, actor.id, body);
      if (result.outcome === "held") return NextResponse.json({ hold: result.hold }, { status: result.created ? 201 : 200, headers });
      if (result.outcome === "invalid") return invalid();
      if (result.outcome === "unavailable") return unavailable();
      return NextResponse.json({ code: "hold_" + result.outcome }, { status: 409, headers });
    }
    if (body.confirmed !== true || typeof body.holdId !== "string" || !idPattern.test(body.holdId)) return invalid();
    if (request.method === "PUT") {
      const quote = body.quote;
      if (typeof quote?.currency !== "string" || !/^[A-Z]{3}$/.test(quote.currency) ||
          typeof quote.totalMinor !== "string" || !/^(0|[1-9]\d{0,18})$/.test(quote.totalMinor)) return invalid();
      const result = await confirmInventoryReservation(db, body.inventoryId, actor.id, body.holdId, quote);
      if (result.outcome === "confirmed") {
        return NextResponse.json({ reservation: result.reservation }, { status: result.created ? 201 : 200, headers });
      }
      if (result.outcome === "unavailable") return unavailable();
      return NextResponse.json({ code: "reservation_" + result.outcome }, { status: 409, headers });
    }
    if (body.action !== "release" && body.action !== "cancel") return invalid();
    const operation = body.action === "release" ? releaseInventoryHold : cancelInventoryReservation;
    return await operation(db, body.inventoryId, actor.id, body.holdId)
      ? new NextResponse(null, { status: 204, headers }) : unavailable();
  } catch {
    return NextResponse.json({ code: "reservation_unavailable" }, { status: 500, headers });
  }
}

export { handle as GET, handle as POST, handle as PUT, handle as DELETE };
