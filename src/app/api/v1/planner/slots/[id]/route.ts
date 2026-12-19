import { NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { plannerActionRevision, plannerReplayCredential } from "@/lib/planner-sync-request";
import { runPlannerMutation } from "@/lib/planner-sync-device";
import { db } from "@/lib/db";
import { readBoundedJson } from "@/lib/bounded-json";
import { cancelPlannerSlot, parsePlannerSlotEdit, revisePlannerSlot } from "@/lib/planner-slots";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
    const expectedSubject = request.headers.get("X-Escapade-Subject");
    if (expectedSubject !== null && expectedSubject !== user.id) {
      return NextResponse.json({ code: "session_changed" }, { status: 403 });
    }
    const payload = await readBoundedJson(request.body, 16 * 1024);
    if (payload.outcome === "too_large") return NextResponse.json({ code: "request_too_large" }, { status: 413 });
    const input = parsePlannerSlotEdit(payload.outcome === "ready" ? payload.body : null);
    if (!input) return NextResponse.json({ code: "invalid_slot_edit" }, { status: 400 });
    const actor = await resolveAppUser(db.user, user);
    const credential = await plannerReplayCredential(request, user.id);
    if (credential === null || (credential && !actor)) {
      return NextResponse.json({ code: "sync_device_required" }, { status: 403 });
    }
    if (!actor) return NextResponse.json({ code: "slot_not_found" }, { status: 404 });
    const { id } = await params;
    const result = await revisePlannerSlot(db, actor.id, id, input, credential);
    if (result.outcome === "device_required") return NextResponse.json({ code: "sync_device_required" }, { status: 403 });
    if (result.outcome === "missing") return NextResponse.json({ code: "slot_not_found" }, { status: 404 });
    if (result.outcome !== "saved") return NextResponse.json({ code: "slot_" + result.outcome }, { status: 409 });
    return NextResponse.json({ slot: result.slot }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ code: "planner_unavailable" }, { status: 500 });
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
    const expectedSubject = request.headers.get("X-Escapade-Subject");
    if (expectedSubject !== null && expectedSubject !== user.id) {
      return NextResponse.json({ code: "session_changed" }, { status: 403 });
    }
    const actor = await resolveAppUser(db.user, user);
    const credential = await plannerReplayCredential(request, user.id);
    if (credential === null || (credential && !actor)) {
      return NextResponse.json({ code: "sync_device_required" }, { status: 403 });
    }
    const { id } = await params;
    const revision = plannerActionRevision(request);
    if (revision === null) {
      return NextResponse.json({ code: "invalid_slot_revision" }, { status: 400 });
    }
    const mutation = actor ? await runPlannerMutation(db, actor.id, credential,
      tx => cancelPlannerSlot(tx, actor.id, id, revision))
      : { authorized: true, value: "missing" } as const;
    if (!mutation.authorized) return NextResponse.json({ code: "sync_device_required" }, { status: 403 });
    const result = mutation.value;
    if (result === "completed") return NextResponse.json({ code: "slot_completed" }, { status: 409 });
    if (result === "stale") return NextResponse.json({ code: "slot_stale" }, { status: 409 });
    return result === "cancelled" ? new NextResponse(null, { status: 204 })
      : NextResponse.json({ code: "slot_not_found" }, { status: 404 });
  } catch {
    return NextResponse.json({ code: "planner_unavailable" }, { status: 500 });
  }
}
