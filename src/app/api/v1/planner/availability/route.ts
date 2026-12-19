import { NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { readBoundedJson } from "@/lib/bounded-json";
import { db } from "@/lib/db";
import { parseAvailability, readAvailabilityState, replaceAvailability } from "@/lib/owned-availability";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };
const error = (code: string, status: number) => NextResponse.json({ code }, { status, headers });

async function handle(request: Request) {
  try {
    const client = await createServerSupabaseClient();
    const { data: { user }, error: authError } = await client.auth.getUser();
    if (authError || !user) return error("unauthorized", 401);
    if (request.headers.get("X-Escapade-Subject") !== user.id) return error("session_changed", 403);
    if (request.method === "GET") {
      const actor = await resolveAppUser(db.user, user);
      const state = actor
        ? await db.$transaction(tx => readAvailabilityState(tx, actor.id), { isolationLevel: "RepeatableRead" })
        : { availability: null, revision: 0 };
      return NextResponse.json(state, { headers });
    }
    const payload = await readBoundedJson(request.body, 8192);
    if (payload.outcome === "too_large") return error("request_too_large", 413);
    const body = payload.outcome === "ready" ? payload.body : null;
    const input = parseAvailability(body);
    const expectedRevision = body?.expectedRevision;
    if (!input || (expectedRevision !== undefined &&
      (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0 || expectedRevision > 2_147_483_647))) {
      return error("invalid_availability", 400);
    }
    const actor = await resolveAppUser(db.user, user, true);
    if (!actor) return error("profile_unavailable", 409);
    const revision = await replaceAvailability(db, actor.id, input, expectedRevision);
    if (revision === null) return error("stale_availability", 409);
    return NextResponse.json({ availability: input, revision }, { headers });
  } catch {
    return error("availability_unavailable", 500);
  }
}

export { handle as GET, handle as PUT };
