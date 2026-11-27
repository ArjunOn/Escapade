import { NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { db } from "@/lib/db";
import { parseMemoryInterest, readPlannerMemory, rememberPlannerInterest, setPlannerMemoryConsent } from "@/lib/planner-memory";
import { createServerSupabaseClient } from "@/lib/supabase/server";

async function memoryResponse(request: Request) {
  const client = await createServerSupabaseClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  const expectedSubject = request.headers.get("X-Escapade-Subject");
  if (expectedSubject !== null && expectedSubject !== user.id) {
    return NextResponse.json({ code: "session_changed" }, { status: 403 });
  }
  const actor = await resolveAppUser(db.user, user, request.method === "PUT");
  const now = new Date();
  const headers = { "Cache-Control": "private, no-store" };

  if (request.method === "GET") {
    const memory = actor ? await readPlannerMemory(db, actor.id, now) : { allowed: false, items: [] };
    return NextResponse.json(memory, { headers });
  }
  const body = await request.json().catch(() => null);
  if (request.method === "PUT") {
    if (typeof body?.allowed !== "boolean") return NextResponse.json({ code: "invalid_consent" }, { status: 400 });
    if (!actor) return NextResponse.json({ code: "profile_unavailable" }, { status: 409 });
    await setPlannerMemoryConsent(db, actor.id, body.allowed);
    return NextResponse.json({ allowed: body.allowed }, { headers });
  }

  const interest = parseMemoryInterest(body?.interest);
  if (!interest) return NextResponse.json({ code: "invalid_interest" }, { status: 400 });
  if (!actor) return NextResponse.json({ code: "memory_disabled" }, { status: 403 });
  const result = await rememberPlannerInterest(db, actor.id, interest, now);
  if (result.outcome === "disabled") return NextResponse.json({ code: "memory_disabled" }, { status: 403 });
  if (result.outcome === "limit") return NextResponse.json({ code: "memory_limit" }, { status: 409 });
  const { id, expiresAt } = result.item;
  return NextResponse.json({ item: { id, interest, expiresAt } }, {
    status: result.outcome === "created" ? 201 : 200, headers,
  });
}

async function handle(request: Request) {
  try {
    return await memoryResponse(request);
  } catch {
    return NextResponse.json({ code: "memory_unavailable" }, { status: 500 });
  }
}

export { handle as GET, handle as PUT, handle as POST };
