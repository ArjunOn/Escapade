import { NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { permitsPlannerReplay } from "@/lib/planner-sync-request";
import { db } from "@/lib/db";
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
    const body = await request.json().catch(() => null);
    const { id } = await params;
    if (body?.completeOnly === true) {
      if (!await permitsPlannerReplay(request, session.subject, session.actor?.id)) {
        return NextResponse.json({ code: "sync_device_required" }, { status: 403 });
      }
      const completion = session.actor ? await markPlannerSlotComplete(db, session.actor.id, id, new Date()) : null;
      return completion ? NextResponse.json({ completion }) : NextResponse.json({ code: "slot_unavailable" }, { status: 404 });
    }
    const input = parseReflection(body);
    const previous = body?.previousReflection === undefined ? undefined
      : parseReflection({ reflection: body.previousReflection });
    if (!input || previous === null) return NextResponse.json({ code: "invalid_reflection" }, { status: 400 });
    const now = new Date();
    const completion = session.actor
      ? await completePlannerSlot(db, session.actor.id, id, input.reflection, now, previous?.reflection) : null;
    if (completion) return NextResponse.json({ completion }, { headers: { "Cache-Control": "private, no-store" } });
    if (previous && session.actor && await db.plannerSlot.findFirst({
      where: { id, userId: session.actor.id, cancelledAt: null, startsAt: { lte: now } }, select: { id: true },
    })) return NextResponse.json({ code: "reflection_changed" }, { status: 409 });
    return NextResponse.json({ code: "slot_unavailable" }, { status: 404 });
  } catch {
    return NextResponse.json({ code: "completion_unavailable" }, { status: 500 });
  }
}
