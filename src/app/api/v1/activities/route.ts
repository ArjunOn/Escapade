import { NextRequest, NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { createCustomActivity, listCustomActivities, parseCustomActivity } from "@/lib/custom-activities";
import { db } from "@/lib/db";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  try {
    const client = await createServerSupabaseClient();
    const { data: { user }, error } = await client.auth.getUser();
    if (error || !user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
    const query = request.nextUrl.searchParams;
    const text = query.get("q")?.trim() ?? "";
    const category = query.get("category")?.trim() ?? "";
    const after = query.get("after");
    if (text.length > 160 || category.length > 80 || (after !== null && !/^[A-Za-z0-9_-]{1,120}$/.test(after))) {
      return NextResponse.json({ code: "invalid_filter" }, { status: 400 });
    }
    const actor = await resolveAppUser(db.user, user);
    return NextResponse.json(actor ? await listCustomActivities(db, actor.id, { text, category, after })
      : { activities: [], nextCursor: null });
  } catch {
    return NextResponse.json({ code: "activities_unavailable" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const client = await createServerSupabaseClient();
    const { data: { user }, error } = await client.auth.getUser();
    if (error || !user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
    const input = parseCustomActivity(await request.json().catch(() => null));
    if (!input) return NextResponse.json({ code: "invalid_activity" }, { status: 400 });
    const actor = await resolveAppUser(db.user, user, true);
    if (!actor) return NextResponse.json({ code: "profile_unavailable" }, { status: 409 });
    const result = await createCustomActivity(db, actor.id, input);
    if (result.outcome === "conflict") return NextResponse.json({ code: "activity_key_conflict" }, { status: 409 });
    return NextResponse.json({ activity: result.activity }, { status: result.created ? 201 : 200 });
  } catch {
    return NextResponse.json({ code: "activities_unavailable" }, { status: 500 });
  }
}
