import { NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { db } from "@/lib/db";
import { completePlannerSlot, parseReflection, readSlotCompletion } from "@/lib/planner-completion";
import { createServerSupabaseClient } from "@/lib/supabase/server";

type Context = { params: Promise<{ id: string }> };

async function getActor() {
  const client = await createServerSupabaseClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user) return { unauthorized: true } as const;
  return { unauthorized: false, actor: await resolveAppUser(db.user, user) } as const;
}

export async function GET(_request: Request, { params }: Context) {
  try {
    const session = await getActor();
    if (session.unauthorized) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
    const { id } = await params;
    const completion = session.actor ? await readSlotCompletion(db, session.actor.id, id) : null;
    return completion ? NextResponse.json({ completion }) : NextResponse.json({ code: "slot_not_found" }, { status: 404 });
  } catch {
    return NextResponse.json({ code: "completion_unavailable" }, { status: 500 });
  }
}

export async function PUT(request: Request, { params }: Context) {
  try {
    const session = await getActor();
    if (session.unauthorized) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
    const input = parseReflection(await request.json().catch(() => null));
    if (!input) return NextResponse.json({ code: "invalid_reflection" }, { status: 400 });
    const { id } = await params;
    const completion = session.actor
      ? await completePlannerSlot(db, session.actor.id, id, input.reflection, new Date()) : null;
    return completion ? NextResponse.json({ completion }) : NextResponse.json({ code: "slot_unavailable" }, { status: 404 });
  } catch {
    return NextResponse.json({ code: "completion_unavailable" }, { status: 500 });
  }
}
