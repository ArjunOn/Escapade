import { NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { db } from "@/lib/db";
import { listPsAiaAvailabilityAccess, listPsAiaAvailabilityGrants, revokePsAiaAvailabilityGrant } from "@/lib/ps-aia-availability";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };
const grantId = /^[a-zA-Z0-9_-]{1,120}$/;
const respond = (body: object, status = 200) => NextResponse.json(body, { status, headers });

async function handle(request: Request) {
  try {
    const auth = await createServerSupabaseClient();
    const { data: { user }, error } = await auth.auth.getUser();
    if (error || !user) return respond({ code: "unauthorized" }, 401);
    if (request.headers.get("X-Escapade-Subject") !== user.id) return respond({ code: "session_changed" }, 403);
    const owner = await resolveAppUser(db.user, user);
    if (!owner) return respond({ code: "profile_unavailable" }, 404);
    const query = new URL(request.url).searchParams;
    const id = query.get("id");
    const after = query.get("after");
    if ((id !== null && !grantId.test(id)) || (after !== null && !grantId.test(after)) ||
        (id !== null && after !== null) || query.getAll("id").length > 1 || query.getAll("after").length > 1) {
      return respond({ code: "invalid_grant_query" }, 400);
    }
    if (request.method === "DELETE") {
      if (!id || after) return respond({ code: "invalid_grant_query" }, 400);
      return await revokePsAiaAvailabilityGrant(db, owner.id, id)
        ? new Response(null, { status: 204, headers }) : respond({ code: "grant_unavailable" }, 404);
    }
    if (id) {
      const access = await listPsAiaAvailabilityAccess(db, owner.id, id);
      return access ? respond({ access }) : respond({ code: "grant_unavailable" }, 404);
    }
    return respond(await listPsAiaAvailabilityGrants(db, owner.id, after));
  } catch {
    return respond({ code: "grant_unavailable" }, 500);
  }
}

export { handle as GET, handle as DELETE };
