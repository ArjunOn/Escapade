import { NextRequest, NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { db } from "@/lib/db";
import { readBoundedJson } from "@/lib/bounded-json";
import { acceptPlanningGroupInvitation, createPrivatePlanningGroup, invitePlanningGroupMember, leavePlanningGroup, listPrivatePlanningGroups, revokePlanningGroupMember } from "@/lib/planning-group";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };
const identifier = /^[A-Za-z0-9_-]{1,100}$/;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

async function handle(request: NextRequest) {
  if (process.env.ESCAPADE_PRIVATE_GROUPS_ENABLED !== "true") {
    return NextResponse.json({ code: "not_found" }, { status: 404, headers });
  }
  try {
    const client = await createServerSupabaseClient();
    const { data: { user }, error } = await client.auth.getUser();
    if (!user || error) return NextResponse.json({ code: "unauthorized" }, { status: 401, headers });
    if (request.headers.get("X-Escapade-Subject") !== user.id) {
      return NextResponse.json({ code: "session_changed" }, { status: 403, headers });
    }
    const actor = await resolveAppUser(db.user, user);
    if (request.method === "GET") {
      const after = request.nextUrl.searchParams.get("after");
      if (after !== null && !identifier.test(after)) {
        return NextResponse.json({ code: "invalid_cursor" }, { status: 400, headers });
      }
      const page = actor ? await listPrivatePlanningGroups(db, actor.id, after ?? undefined)
        : { groups: [], nextCursor: null };
      const eligible = actor && await db.user.findFirst({
        where: { id: actor.id, authUserId: user.id, privatePlanningGroupAllowed: true, adultEligibilityVerified: true }, select: { id: true },
      });
      return NextResponse.json({ ...page, canCreate: Boolean(eligible) }, { headers });
    }

    const payload = await readBoundedJson(request.body, 8192);
    if (payload.outcome === "too_large") return NextResponse.json({ code: "request_too_large" }, { status: 413, headers });
    const body = payload.outcome === "ready" ? payload.body : null;
    if (request.method === "PUT" || (request.method === "DELETE" && body?.memberSubject !== undefined)) {
      const inviting = request.method === "PUT";
      if (typeof body?.groupId !== "string" || !identifier.test(body.groupId) ||
          typeof body.memberSubject !== "string" || !uuid.test(body.memberSubject) ||
          (inviting ? body.role !== "VIEWER" && body.role !== "EDITOR" : body.confirmed !== true)) {
        return NextResponse.json({ code: "invalid_membership_request" }, { status: 400, headers });
      }
      const member = actor && await db.user.findUnique({
        where: { authUserId: body.memberSubject.toLowerCase() }, select: { id: true },
      });
      const changed = actor && member && (inviting
        ? await invitePlanningGroupMember(db, body.groupId, actor.id, member.id, body.role)
        : await revokePlanningGroupMember(db, body.groupId, actor.id, member.id));
      return changed ? new NextResponse(null, { status: 204, headers })
        : NextResponse.json({ code: "membership_unavailable" }, { status: 404, headers });
    }

    if (request.method === "PATCH" || request.method === "DELETE") {
      const accepting = request.method === "PATCH";
      if (typeof body?.groupId !== "string" || !identifier.test(body.groupId) ||
          (accepting ? typeof body.invitationId !== "string" ||
            !uuid.test(body.invitationId) : body.confirmed !== true)) {
        return NextResponse.json({ code: "invalid_membership_request" }, { status: 400, headers });
      }
      const changed = actor && (accepting
        ? await acceptPlanningGroupInvitation(db, body.groupId, actor.id, body.invitationId)
        : await leavePlanningGroup(db, body.groupId, actor.id));
      return changed ? new NextResponse(null, { status: 204, headers })
        : NextResponse.json({ code: "membership_unavailable" }, { status: 404, headers });
    }

    if (typeof body?.operationId !== "string" || !identifier.test(body.operationId) || typeof body.name !== "string") {
      return NextResponse.json({ code: "invalid_group" }, { status: 400, headers });
    }
    const group = actor && await createPrivatePlanningGroup(db, actor.id, body.operationId, body.name);
    if (!group) return NextResponse.json({ code: "group_unavailable" }, { status: 409, headers });
    return NextResponse.json({ group: { id: group.id, name: group.name, role: "OWNER" } }, { headers });
  } catch {
    return NextResponse.json({ code: "group_unavailable" }, { status: 500, headers });
  }
}

export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE };
