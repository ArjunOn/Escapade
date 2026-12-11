import { NextRequest, NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { readBoundedJson } from "@/lib/bounded-json";
import { db } from "@/lib/db";
import { operatorSubjectPattern } from "@/lib/operator-subject";
import { groupMessagesEnabled, listGroupMessages, parseGroupMessage, sendGroupMessage, withdrawGroupMessage } from "@/lib/planning-group-message";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };
const identifier = /^[A-Za-z0-9_-]{1,100}$/;
const error = (code: string, status: number) => NextResponse.json({ code }, { status, headers });

async function handle(request: NextRequest) {
  if (!groupMessagesEnabled()) return error("not_found", 404);
  try {
    const client = await createServerSupabaseClient();
    const { data: { user }, error: authError } = await client.auth.getUser();
    if (!user || authError) return error("unauthorized", 401);
    if (request.headers.get("X-Escapade-Subject") !== user.id) return error("session_changed", 403);
    const actor = await resolveAppUser(db.user, user);
    if (!actor) return error("messages_unavailable", 404);
    if (request.method === "GET") {
      const query = request.nextUrl.searchParams;
      const groupId = query.get("groupId");
      const before = query.get("before");
      if (!groupId || !identifier.test(groupId) || (before !== null && !identifier.test(before)) ||
          query.getAll("groupId").length !== 1 || query.getAll("before").length > 1) {
        return error("invalid_message_query", 400);
      }
      const page = await listGroupMessages(db, groupId, actor.id, before);
      return page ? NextResponse.json(page, { headers }) : error("messages_unavailable", 404);
    }
    const payload = await readBoundedJson(request.body, 8192);
    if (payload.outcome === "too_large") return error("request_too_large", 413);
    if (payload.outcome !== "ready" || !payload.body || typeof payload.body !== "object") {
      return error("invalid_message", 400);
    }
    const { groupId, confirmed } = payload.body;
    if (typeof groupId !== "string" || !identifier.test(groupId) || confirmed !== true) return error("invalid_message", 400);
    if (request.method === "DELETE") {
      const { id } = payload.body;
      if (typeof id !== "string" || !identifier.test(id)) return error("invalid_message", 400);
      return await withdrawGroupMessage(db, groupId, actor.id, id)
        ? new NextResponse(null, { status: 204, headers }) : error("messages_unavailable", 404);
    }
    const { operationId } = payload.body;
    const body = parseGroupMessage(payload.body.body);
    if (!body || typeof operationId !== "string" || !operatorSubjectPattern.test(operationId)) return error("invalid_message", 400);
    const saved = await sendGroupMessage(db, groupId, actor.id, operationId.toLowerCase(), body);
    if (saved.outcome === "missing") return error("messages_unavailable", 404);
    if (saved.outcome === "conflict") return error("message_operation_conflict", 409);
    return NextResponse.json({ message: saved.message }, { status: saved.created ? 201 : 200, headers });
  } catch {
    return error("messages_unavailable", 500);
  }
}

export { handle as GET, handle as POST, handle as DELETE };
