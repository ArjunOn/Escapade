import { NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { readBoundedJson } from "@/lib/bounded-json";
import { db } from "@/lib/db";
import {
  availabilityGrantId, configuredAvailabilityConsumers, createPsAiaAvailabilityGrant, listPsAiaAvailabilityAccess,
  listPsAiaAvailabilityGrants, parseAvailabilityUtc, revokePsAiaAvailabilityGrant,
} from "@/lib/ps-aia-availability";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };
const respond = (body: object, status = 200) => NextResponse.json(body, { status, headers });

async function handle(request: Request) {
  try {
    const auth = await createServerSupabaseClient();
    const { data: { user }, error } = await auth.auth.getUser();
    if (error || !user) return respond({ code: "unauthorized" }, 401);
    if (request.headers.get("X-Escapade-Subject") !== user.id) return respond({ code: "session_changed" }, 403);
    const owner = await resolveAppUser(db.user, user);
    if (!owner) return respond({ code: "profile_unavailable" }, 404);
    const query = new URL(request.url).searchParams;
    const consumers = configuredAvailabilityConsumers(process.env.ESCAPADE_AVAILABILITY_CONSUMERS);
    if (request.method === "POST") {
      if (query.size) return respond({ code: "invalid_grant_query" }, 400);
      const payload = await readBoundedJson(request.body, 4096);
      if (payload.outcome === "too_large") return respond({ code: "request_too_large" }, 413);
      if (payload.outcome !== "ready" || !payload.body || typeof payload.body !== "object") {
        return respond({ code: "invalid_consent" }, 400);
      }
      const input = payload.body;
      const from = parseAvailabilityUtc(input?.from);
      const to = parseAvailabilityUtc(input?.to);
      const expiresAt = parseAvailabilityUtc(input?.expiresAt);
      if (input?.confirmed !== true || !from || !to || !expiresAt) return respond({ code: "invalid_consent" }, 400);
      if (!consumers.includes(input.consumerId)) return respond({ code: "consumer_unavailable" }, 403);
      const grant = await createPsAiaAvailabilityGrant(db, owner.id, input.consumerId, { from, to }, expiresAt);
      return grant ? respond({ grant }) : respond({ code: "grant_conflict_or_invalid_window" }, 409);
    }
    if (request.method === "GET" && query.size === 1 && query.get("options") === "1") return respond({ consumers });
    const id = query.get("id");
    const after = query.get("after");
    const accessAfter = query.get("accessAfter");
    if ((id !== null && !availabilityGrantId.test(id)) || (after !== null && !availabilityGrantId.test(after)) ||
        (accessAfter !== null && (!id || request.method !== "GET" || !availabilityGrantId.test(accessAfter))) ||
        query.getAll("accessAfter").length > 1 ||
        (id !== null && after !== null) || query.getAll("id").length > 1 || query.getAll("after").length > 1) {
      return respond({ code: "invalid_grant_query" }, 400);
    }
    if (request.method === "DELETE") {
      if (!id || after) return respond({ code: "invalid_grant_query" }, 400);
      return await revokePsAiaAvailabilityGrant(db, owner.id, id)
        ? new Response(null, { status: 204, headers }) : respond({ code: "grant_unavailable" }, 404);
    }
    if (id) {
      const access = await listPsAiaAvailabilityAccess(db, owner.id, id, accessAfter ?? undefined);
      return access ? respond({ access }) : respond({ code: "grant_unavailable" }, 404);
    }
    return respond(await listPsAiaAvailabilityGrants(db, owner.id, after));
  } catch {
    return respond({ code: "grant_unavailable" }, 500);
  }
}

export { handle as GET, handle as POST, handle as DELETE };
