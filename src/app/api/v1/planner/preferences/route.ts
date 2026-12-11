import { NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { readBoundedJson } from "@/lib/bounded-json";
import { db } from "@/lib/db";
import { parsePlannerPreferences, readPlannerPreferences, savePlannerPreferences } from "@/lib/planner-preferences";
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
      return NextResponse.json({ preferences: actor ? await readPlannerPreferences(db, actor.id) : null }, { headers });
    }
    const payload = await readBoundedJson(request.body, 16384);
    if (payload.outcome === "too_large") return error("request_too_large", 413);
    const input = payload.outcome === "ready" ? parsePlannerPreferences(payload.body) : null;
    if (!input) return error("invalid_preferences", 400);
    const actor = await resolveAppUser(db.user, user, true);
    if (!actor) return error("profile_unavailable", 409);
    return NextResponse.json({ preferences: await savePlannerPreferences(db, actor.id, input) }, { headers });
  } catch {
    return error("preferences_unavailable", 500);
  }
}

export { handle as GET, handle as PUT };
