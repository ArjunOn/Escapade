import { NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { db } from "@/lib/db";
import { parsePlannerPreferences, readPlannerPreferences, savePlannerPreferences } from "@/lib/planner-preferences";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET() {
  try {
    const client = await createServerSupabaseClient();
    const { data: { user }, error } = await client.auth.getUser();
    if (error || !user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
    const actor = await resolveAppUser(db.user, user);
    return NextResponse.json({ preferences: actor ? await readPlannerPreferences(db, actor.id) : null });
  } catch {
    return NextResponse.json({ code: "preferences_unavailable" }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const client = await createServerSupabaseClient();
    const { data: { user }, error } = await client.auth.getUser();
    if (error || !user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
    const input = parsePlannerPreferences(await request.json().catch(() => null));
    if (!input) return NextResponse.json({ code: "invalid_preferences" }, { status: 400 });
    const actor = await resolveAppUser(db.user, user, true);
    if (!actor) return NextResponse.json({ code: "profile_unavailable" }, { status: 409 });
    return NextResponse.json({ preferences: await savePlannerPreferences(db, actor.id, input) });
  } catch {
    return NextResponse.json({ code: "preferences_unavailable" }, { status: 500 });
  }
}
