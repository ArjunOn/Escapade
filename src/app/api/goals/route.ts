import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { resolveAppUser } from "@/lib/app-identity";
import { parseGoalCreate } from "@/lib/api-mutation-input";
import { readGoalsWithProgress } from "@/lib/synced-progress";
import { db } from "@/lib/db";

export async function GET(request: NextRequest) {
  const headers = { "Cache-Control": "private, no-store" };
  const supabase = await createServerSupabaseClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers });
  const view = request.nextUrl.searchParams.get("view");
  if (request.nextUrl.searchParams.getAll("view").length > 1 || (view !== null && view !== "dashboard")) {
    return NextResponse.json({ code: "invalid_view" }, { status: 400, headers });
  }
  const subject = request.headers.get("X-Escapade-Subject");
  if ((view === "dashboard" || subject !== null) && subject !== user.id) {
    return NextResponse.json({ code: "session_changed" }, { status: 403, headers });
  }

  try {
    const actor = await resolveAppUser(db.user, user);
    const goals = actor ? await readGoalsWithProgress(db, actor.id, view === "dashboard" ? 3 : null) : [];
    return NextResponse.json({ goals: view === "dashboard"
      ? goals.map(({ id, title, unit, currentValue, targetValue, status }) => ({ id, title, unit, currentValue, targetValue, status }))
      : goals }, { headers });
  } catch (e) {
    console.error("GET /api/goals error:", e);
    return NextResponse.json({ error: "Failed to fetch goals" }, { status: 500, headers });
  }
}

export async function POST(req: NextRequest) {
  const supabase = await createServerSupabaseClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const input = parseGoalCreate(await req.json().catch(() => null));
    if (!input) return NextResponse.json({ error: "Invalid goal input" }, { status: 400 });

    const actor = await resolveAppUser(db.user, user, true);
    if (!actor) return NextResponse.json({ error: "Profile unavailable" }, { status: 409 });

    const goal = await db.goal.create({
      data: {
        userId: actor.id,
        ...input,
        currentValue: 0,
        status: "active",
      },
    });
    return NextResponse.json({ goal }, { status: 201 });
  } catch (e) {
    console.error("POST /api/goals error:", e);
    return NextResponse.json({ error: "Failed to create goal" }, { status: 500 });
  }
}
