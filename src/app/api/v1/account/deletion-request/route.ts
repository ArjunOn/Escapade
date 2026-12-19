import { NextResponse } from "next/server";
import { cancelDeletionRequest, readPendingDeletion, submitDeletionRequest } from "@/lib/account-deletion-request";
import { resolveAppUser } from "@/lib/app-identity";
import { readBoundedJson } from "@/lib/bounded-json";
import { db } from "@/lib/db";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };
const respond = (body: object, status = 200) => NextResponse.json(body, { status, headers });
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

async function handle(request: Request) {
  try {
    const auth = await createServerSupabaseClient();
    const { data: { user }, error } = await auth.auth.getUser();
    if (error || !user) return respond({ code: "unauthorized" }, 401);
    if (request.headers.get("X-Escapade-Subject") !== user.id) {
      return respond({ code: "session_changed" }, 403);
    }
    const owner = await resolveAppUser(db.user, user);
    if (!owner) return respond({ code: "profile_unavailable" }, 404);
    if (request.method === "GET") {
      return respond({ request: await readPendingDeletion(db, owner.id) });
    }
    const payload = await readBoundedJson(request.body, 4096);
    if (payload.outcome === "too_large") return respond({ code: "request_too_large" }, 413);
    const input = payload.outcome === "ready" ? payload.body : null;
    if (typeof input?.id !== "string" || !uuid.test(input.id)) return respond({ code: "invalid_request" }, 400);
    const id = input.id.toLowerCase();
    if (request.method === "DELETE") {
      return await cancelDeletionRequest(db, owner.id, id)
        ? new Response(null, { status: 204, headers }) : respond({ code: "request_not_found" }, 404);
    }
    if (input.confirmed !== true) return respond({ code: "confirmation_required" }, 400);
    const result = await submitDeletionRequest(db, owner.id, id);
    if (result.outcome === "missing") return respond({ code: "profile_unavailable" }, 404);
    if (result.outcome === "conflict") return respond({ code: "request_conflict" }, 409);
    return respond({ request: result.request }, result.outcome === "created" ? 201 : 200);
  } catch {
    return respond({ code: "request_unavailable" }, 500);
  }
}

export const GET = handle;
export const POST = handle;
export const DELETE = handle;
