import { NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { plannerActionRevision, plannerReplayCredential } from "@/lib/planner-sync-request";
import { runPlannerMutation } from "@/lib/planner-sync-device";
import { db } from "@/lib/db";
import { readBoundedJson } from "@/lib/bounded-json";
import { completePlannerSlot, markPlannerSlotComplete, parseReflection, readSlotCompletion } from "@/lib/planner-completion";
import { createServerSupabaseClient } from "@/lib/supabase/server";

type Context = { params: Promise<{ id: string }> };

async function getActor() {
  const client = await createServerSupabaseClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user) return { unauthorized: true } as const;
  return { unauthorized: false, subject: user.id, actor: await resolveAppUser(db.user, user) } as const;
}

export async function GET(request: Request, { params }: Context) {
  try {
    const session = await getActor();
    if (session.unauthorized) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
    const expectedSubject = request.headers.get("X-Escapade-Subject");
    if (expectedSubject !== null && expectedSubject !== session.subject) {
      return NextResponse.json({ code: "session_changed" }, { status: 403 });
    }
    const { id } = await params;
    const completion = session.actor ? await readSlotCompletion(db, session.actor.id, id) : null;
    return completion ? NextResponse.json({ completion }, { headers: { "Cache-Control": "private, no-store" } })
      : NextResponse.json({ code: "slot_not_found" }, { status: 404 });
  } catch {
    return NextResponse.json({ code: "completion_unavailable" }, { status: 500 });
  }
}

export async function PUT(request: Request, { params }: Context) {
  try {
    const session = await getActor();
    if (session.unauthorized) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
    const expectedSubject = request.headers.get("X-Escapade-Subject");
    if (expectedSubject !== null && expectedSubject !== session.subject) {
      return NextResponse.json({ code: "session_changed" }, { status: 403 });
    }
    const payload = await readBoundedJson(request.body, 64 * 1024);
    if (payload.outcome === "too_large") return NextResponse.json({ code: "request_too_large" }, { status: 413 });
    const body = payload.outcome === "ready" ? payload.body : null;
    const { id } = await params;
    const replaying = request.headers.get("X-Escapade-Planner-Replay") === "1";
    if (replaying && expectedSubject === null) return NextResponse.json({ code: "session_changed" }, { status: 403 });
    const credential = await plannerReplayCredential(request, session.subject);
    const actor = session.actor;
    if (credential === null || (credential && !actor)) {
      return NextResponse.json({ code: "sync_device_required" }, { status: 403 });
    }
    const revision = plannerActionRevision(request);
    if (revision === null) return NextResponse.json({ code: "invalid_slot_revision" }, { status: 400 });
    if (body?.completeOnly === true) {
      const mutation = actor ? await runPlannerMutation(db, actor.id, credential,
        tx => markPlannerSlotComplete(tx, actor.id, id, new Date(), revision))
        : { authorized: true, value: null } as const;
      if (!mutation.authorized) return NextResponse.json({ code: "sync_device_required" }, { status: 403 });
      const completion = mutation.value;
      if (completion === "stale") return NextResponse.json({ code: "slot_stale" }, { status: 409 });
      return completion ? NextResponse.json({ completion }) : NextResponse.json({ code: "slot_unavailable" }, { status: 404 });
    }
    const input = parseReflection(body);
    const previous = body?.previousReflection === undefined ? undefined
      : parseReflection({ reflection: body.previousReflection });
    if (!input || previous === null || (replaying && previous === undefined)) {
      return NextResponse.json({ code: "invalid_reflection" }, { status: 400 });
    }
    const now = new Date();
    const mutation = actor ? await runPlannerMutation(db, actor.id, credential, async tx => {
      const completion = await completePlannerSlot(tx, actor.id, id, input.reflection, now, previous?.reflection, revision);
      if (completion || (!previous && revision === undefined)) return completion;
      const current = await tx.plannerSlot.findFirst({
        where: { id, userId: actor.id, cancelledAt: null, startsAt: { lte: now } }, select: { revision: true },
      });
      return current ? revision !== undefined && current.revision !== revision ? "slot_stale" : "reflection_changed" : null;
    }) : { authorized: true, value: null } as const;
    if (!mutation.authorized) return NextResponse.json({ code: "sync_device_required" }, { status: 403 });
    const completion = mutation.value;
    if (typeof completion === "string") return NextResponse.json({ code: completion }, { status: 409 });
    if (completion) return NextResponse.json({ completion }, { headers: { "Cache-Control": "private, no-store" } });
    return NextResponse.json({ code: "slot_unavailable" }, { status: 404 });
  } catch {
    return NextResponse.json({ code: "completion_unavailable" }, { status: 500 });
  }
}
