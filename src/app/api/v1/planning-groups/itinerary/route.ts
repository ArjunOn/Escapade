import { NextRequest, NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { db } from "@/lib/db";
import { readBoundedJson } from "@/lib/bounded-json";
import { listGroupItinerary, removeGroupItineraryItem, shareOwnedPlannerSlot } from "@/lib/group-itinerary";
import { parsePlannerRange } from "@/lib/planner-slots";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };
const identifier = /^[A-Za-z0-9_-]{1,100}$/;
const pageLimit = 1000;

async function handle(request: NextRequest) {
  if (process.env.ESCAPADE_PRIVATE_GROUPS_ENABLED !== "true") {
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
    if (!actor) return NextResponse.json({ code: "itinerary_unavailable" }, { status: 404, headers });

    if (request.method === "GET") {
      const search = request.nextUrl.searchParams;
      const groupId = search.get("groupId");
      const range = parsePlannerRange(search);
      if (!groupId || !identifier.test(groupId) || !range || range.after !== null) {
        return NextResponse.json({ code: "invalid_itinerary_request" }, { status: 400, headers });
      }
      const items = await listGroupItinerary(db, groupId, actor.id, range.from, range.to, pageLimit + 1);
      if (!items) return NextResponse.json({ code: "itinerary_unavailable" }, { status: 404, headers });
      if (items.length > pageLimit) return NextResponse.json({ code: "itinerary_range_too_large" }, { status: 422, headers });
      return NextResponse.json({ items }, { headers });
    }

    const payload = await readBoundedJson(request.body, 4096);
    if (payload.outcome === "too_large") return NextResponse.json({ code: "request_too_large" }, { status: 413, headers });
    const body = payload.outcome === "ready" ? payload.body : null;
    const publishing = request.method === "POST";
    const itemId = publishing ? body?.slotId : body?.itemId;
    if (typeof body?.groupId !== "string" || !identifier.test(body.groupId) ||
        typeof itemId !== "string" || !identifier.test(itemId) || body.confirmed !== true) {
      return NextResponse.json({ code: "invalid_itinerary_request" }, { status: 400, headers });
    }
    if (publishing) {
      const item = await shareOwnedPlannerSlot(db, body.groupId, actor.id, itemId);
      return item ? NextResponse.json({ item }, { headers })
        : NextResponse.json({ code: "itinerary_unavailable" }, { status: 404, headers });
    }
    return await removeGroupItineraryItem(db, body.groupId, actor.id, itemId)
      ? new NextResponse(null, { status: 204, headers })
      : NextResponse.json({ code: "itinerary_unavailable" }, { status: 404, headers });
  } catch {
    return NextResponse.json({ code: "itinerary_unavailable" }, { status: 500, headers });
  }
}

export { handle as GET, handle as POST, handle as DELETE };
