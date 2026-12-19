import { NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { readBoundedJson } from "@/lib/bounded-json";
import { db } from "@/lib/db";
import { parseMemoryInterest, readPlannerMemory, rememberPlannerInterest, setPlannerMemoryConsent } from "@/lib/planner-memory";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers });

async function memoryResponse(request: Request) {
  const client = await createServerSupabaseClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user) return json({ code: "unauthorized" }, 401);
  const expectedSubject = request.headers.get("X-Escapade-Subject");
  if (expectedSubject !== null && expectedSubject !== user.id) {
    return json({ code: "session_changed" }, 403);
  }
  const actor = await resolveAppUser(db.user, user, request.method === "PUT");
  const now = new Date();

  if (request.method === "GET") {
    const memory = actor ? await readPlannerMemory(db, actor.id, now) : { allowed: false, items: [] };
    return json(memory);
  }
  const payload = await readBoundedJson(request.body, 4096);
  if (payload.outcome === "too_large") return json({ code: "request_too_large" }, 413);
  const body = payload.outcome === "ready" ? payload.body : null;
  if (request.method === "PUT") {
    if (typeof body?.allowed !== "boolean") return json({ code: "invalid_consent" }, 400);
    if (!actor) return json({ code: "profile_unavailable" }, 409);
    await setPlannerMemoryConsent(db, actor.id, body.allowed);
    return json({ allowed: body.allowed });
  }

  const interest = parseMemoryInterest(body?.interest);
  if (!interest) return json({ code: "invalid_interest" }, 400);
  if (!actor) return json({ code: "memory_disabled" }, 403);
  const result = await rememberPlannerInterest(db, actor.id, interest, now);
  if (result.outcome === "disabled") return json({ code: "memory_disabled" }, 403);
  if (result.outcome === "limit") return json({ code: "memory_limit" }, 409);
  const { id, expiresAt } = result.item;
  return json({ item: { id, interest, expiresAt } }, result.outcome === "created" ? 201 : 200);
}

async function handle(request: Request) {
  try {
    return await memoryResponse(request);
  } catch {
    return json({ code: "memory_unavailable" }, 500);
  }
}

export { handle as GET, handle as PUT, handle as POST };
