import { NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { plannerReplayCredential } from "@/lib/planner-sync-request";
import { runPlannerMutation } from "@/lib/planner-sync-device";
import { db } from "@/lib/db";
import { cancelPlannerSlot } from "@/lib/planner-slots";
import { createServerSupabaseClient } from "@/lib/supabase/server";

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
    const mutation = actor ? await runPlannerMutation(db, actor.id, credential, tx => cancelPlannerSlot(tx, actor.id, id))
      : { authorized: true, value: "missing" } as const;
    if (!mutation.authorized) return NextResponse.json({ code: "sync_device_required" }, { status: 403 });
    const result = mutation.value;
    if (result === "completed") return NextResponse.json({ code: "slot_completed" }, { status: 409 });
    return result === "cancelled" ? new NextResponse(null, { status: 204 })
      : NextResponse.json({ code: "slot_not_found" }, { status: 404 });
  } catch {
    return NextResponse.json({ code: "planner_unavailable" }, { status: 500 });
  }
}
