import { NextRequest, NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { plannerReplayCredential } from "@/lib/planner-sync-request";
import { db } from "@/lib/db";
import { readBoundedJson } from "@/lib/bounded-json";
import { createPlannerSlot, listPlannerSlots, parsePlannerRange, parsePlannerSlot } from "@/lib/planner-slots";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
    const payload = await readBoundedJson(request.body, 16 * 1024);
    if (payload.outcome === "too_large") return NextResponse.json({ code: "request_too_large" }, { status: 413 });
    const body = payload.outcome === "ready" ? payload.body : null;
    if (body?.expectedSubject !== undefined && body.expectedSubject !== user.id) {
      return NextResponse.json({ code: "session_changed" }, { status: 403 });
    }
    const input = parsePlannerSlot(body);
    if (!input) return NextResponse.json({ code: "invalid_slot" }, { status: 400 });
    const credential = await plannerReplayCredential(request, user.id);
    const actor = await resolveAppUser(db.user, user, credential === undefined);
    if (credential === null || (credential && !actor)) {
      return NextResponse.json({ code: "sync_device_required" }, { status: 403 });
    }
    if (!actor) return NextResponse.json({ code: "profile_unavailable" }, { status: 409 });
    const result = await createPlannerSlot(db, actor.id, input, credential);
    if (result.outcome === "device_required") return NextResponse.json({ code: "sync_device_required" }, { status: 403 });
    if (result.outcome === "activity_missing") return NextResponse.json({ code: "activity_not_found" }, { status: 404 });
    if (result.outcome === "catalog_missing") return NextResponse.json({ code: "catalog_event_not_found" }, { status: 404 });
    if (result.outcome === "catalog_changed") return NextResponse.json({ code: "catalog_event_changed" }, { status: 409 });
    if (result.outcome === "travel_conflict") return NextResponse.json({ code: "slot_travel_conflict" }, { status: 409 });
    if (result.outcome === "overlap") return NextResponse.json({ code: "slot_overlaps" }, { status: 409 });
    if (result.outcome === "cancelled") return NextResponse.json({ code: "slot_cancelled" }, { status: 409 });
    if (result.outcome === "conflict") return NextResponse.json({ code: "slot_key_conflict" }, { status: 409 });
    return NextResponse.json({ slot: result.slot }, { status: result.created ? 201 : 200 });
  } catch {
    return NextResponse.json({ code: "planner_unavailable" }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
    const expectedSubject = request.headers.get("X-Escapade-Subject");
    if (expectedSubject !== null && expectedSubject !== user.id) {
      return NextResponse.json({ code: "session_changed" }, { status: 403 });
    }
    const range = parsePlannerRange(request.nextUrl.searchParams);
    if (!range) return NextResponse.json({ code: "invalid_range" }, { status: 400 });

    const actor = await resolveAppUser(db.user, user);
    const page = actor ? await listPlannerSlots(db, actor.id, range) : { slots: [], nextCursor: null };
    if (!page) return NextResponse.json({ code: "invalid_cursor" }, { status: 400 });
    return NextResponse.json(page, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ code: "planner_unavailable" }, { status: 500 });
  }
}
