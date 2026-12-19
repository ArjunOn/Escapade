import { NextRequest, NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { db } from "@/lib/db";
import { readBoundedJson } from "@/lib/bounded-json";
import { listGroupExpenseShares, readGroupExpenseShare, saveGroupExpenseAllocation, withdrawOwnedGroupExpenseAllocation } from "@/lib/group-expense";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };
const identifier = /^[A-Za-z0-9_-]{1,100}$/;
const subjectPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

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
    const unavailable = () => NextResponse.json({ code: "allocation_unavailable" }, { status: 404, headers });
    const invalid = () => NextResponse.json({ code: "invalid_allocation" }, { status: 400, headers });
    if (!actor) return unavailable();

    if (request.method === "GET") {
      const groupId = request.nextUrl.searchParams.get("groupId");
      const allocationId = request.nextUrl.searchParams.get("allocationId");
      const after = request.nextUrl.searchParams.get("after");
      if (!groupId || !identifier.test(groupId) ||
          (after !== null && (!identifier.test(after) || allocationId !== null))) return invalid();
      if (allocationId === null) {
        const page = await listGroupExpenseShares(db, groupId, actor.id, after ?? undefined);
        return page ? NextResponse.json(page, { headers }) : unavailable();
      }
      if (!identifier.test(allocationId)) return invalid();
      const share = await readGroupExpenseShare(db, groupId, actor.id, allocationId);
      return share ? NextResponse.json({ share }, { headers }) : unavailable();
    }

    const payload = await readBoundedJson(request.body, 32 * 1024);
    if (payload.outcome === "too_large") return NextResponse.json({ code: "request_too_large" }, { status: 413, headers });
    const body = payload.outcome === "ready" ? payload.body : null;
    if (request.method === "DELETE") {
      if (typeof body?.groupId !== "string" || !identifier.test(body.groupId) ||
          typeof body.allocationId !== "string" || !identifier.test(body.allocationId) ||
          body.confirmed !== true) return invalid();
      return await withdrawOwnedGroupExpenseAllocation(db, body.groupId, actor.id, body.allocationId)
        ? new NextResponse(null, { status: 204, headers }) : unavailable();
    }

    if (typeof body?.operationId !== "string" || !identifier.test(body.operationId)) return invalid();
    const subjects: unknown = body?.participantSubjects;
    if (typeof body?.groupId !== "string" || !identifier.test(body.groupId) ||
        typeof body.expenseId !== "string" || !identifier.test(body.expenseId) || body.confirmed !== true ||
        !Array.isArray(subjects) || subjects.length < 2 || subjects.length > 100 ||
        !subjects.every((id): id is string => typeof id === "string" && subjectPattern.test(id))) return invalid();
    const normalized = subjects.map(id => id.toLowerCase());
    if (new Set(normalized).size !== normalized.length || !normalized.includes(user.id)) return invalid();
    const participants = await db.user.findMany({
      where: { authUserId: { in: normalized } }, select: { id: true },
    });
    if (participants.length !== normalized.length) return unavailable();
    const result = await saveGroupExpenseAllocation(db, body.groupId, actor.id, body.expenseId, participants.map(row => row.id), body.operationId);
    if (result.outcome === "denied") return unavailable();
    if (result.outcome === "conflict") return NextResponse.json({ code: "allocation_conflict" }, { status: 409, headers });
    if (result.outcome !== "saved") return unavailable();
    return NextResponse.json({ allocationId: result.id }, { status: result.created ? 201 : 200, headers });
  } catch {
    return NextResponse.json({ code: "allocation_unavailable" }, { status: 500, headers });
  }
}

export { handle as GET, handle as POST, handle as DELETE };
