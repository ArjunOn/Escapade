import { NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { db } from "@/lib/db";
import { createPlannerSlot, parsePlannerSlot } from "@/lib/planner-slots";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
    const input = parsePlannerSlot(await request.json().catch(() => null));
    if (!input) return NextResponse.json({ code: "invalid_slot" }, { status: 400 });
    const actor = await resolveAppUser(db.user, user, true);
    if (!actor) return NextResponse.json({ code: "profile_unavailable" }, { status: 409 });
    const result = await createPlannerSlot(db, actor.id, input);
    if (result.outcome === "overlap") return NextResponse.json({ code: "slot_overlaps" }, { status: 409 });
    if (result.outcome === "conflict") return NextResponse.json({ code: "slot_key_conflict" }, { status: 409 });
    return NextResponse.json({ slot: result.slot }, { status: result.created ? 201 : 200 });
  } catch {
    return NextResponse.json({ code: "planner_unavailable" }, { status: 500 });
  }
}
