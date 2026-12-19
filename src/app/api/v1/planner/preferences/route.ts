import { NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { readBoundedJson } from "@/lib/bounded-json";
import { db } from "@/lib/db";
import { parsePlannerPreferences, readPlannerPreferenceState, savePlannerPreferences } from "@/lib/planner-preferences";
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
      const state = actor ? await readPlannerPreferenceState(db, actor.id) : { preferences: null, revision: 0 };
      return NextResponse.json(state, { headers });
    }
    const payload = await readBoundedJson(request.body, 16384);
    if (payload.outcome === "too_large") return error("request_too_large", 413);
    const body = payload.outcome === "ready" ? payload.body : null;
    const input = parsePlannerPreferences(body);
    const expectedRevision = body && typeof body === "object" && !Array.isArray(body)
      ? (body as Record<string, unknown>).expectedRevision : undefined;
    if (!input || (expectedRevision !== undefined &&
      (!Number.isSafeInteger(expectedRevision) || (expectedRevision as number) < 0 || (expectedRevision as number) > 2_147_483_647))) {
      return error("invalid_preferences", 400);
    }
    const actor = await resolveAppUser(db.user, user, true);
    if (!actor) return error("profile_unavailable", 409);
    const state = await savePlannerPreferences(db, actor.id, input, expectedRevision as number | undefined);
    if (!state) return error("stale_preferences", 409);
    return NextResponse.json(state, { headers });
  } catch {
    return error("preferences_unavailable", 500);
  }
}

export { handle as GET, handle as PUT };
