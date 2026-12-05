import { NextRequest, NextResponse } from "next/server";
import { readBoundedJson } from "@/lib/bounded-json";
import { db } from "@/lib/db";
import { groupReportReviewEnabled, isGroupReportOperator } from "@/lib/group-report-operators";
import { changeGroupSuspension } from "@/lib/group-suspension";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };
const reportId = /^[a-z0-9]{1,100}$/;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const groupIdPattern = /^[A-Za-z0-9_-]{1,100}$/;
const pageSize = 25;

async function handle(request: NextRequest) {
  const error = (code: string, status: number) => NextResponse.json({ code }, { status, headers });
  if (!groupReportReviewEnabled()) return error("not_found", 404);
  try {
    const client = await createServerSupabaseClient();
    const { data: { user }, error: authError } = await client.auth.getUser();
    if (!user || authError) return error("unauthorized", 401);
    if (request.headers.get("X-Escapade-Subject") !== user.id) return error("session_changed", 403);
    if (!isGroupReportOperator(user.id)) return error("not_found", 404);

    if (request.method === "GET") {
      const after = request.nextUrl.searchParams.get("after");
      const queue = request.nextUrl.searchParams.get("queue");
      if (queue === "suspended") {
        if (after !== null && !groupIdPattern.test(after)) return error("invalid_cursor", 400);
        const rows = await db.planningGroup.findMany({
          where: { suspendedAt: { not: null }, ...(after !== null && { id: { gt: after } }) },
          select: { id: true, suspendedAt: true }, orderBy: { id: "asc" }, take: pageSize + 1,
        });
        return NextResponse.json({ groups: rows.slice(0, pageSize),
          nextCursor: rows.length > pageSize ? rows[pageSize - 1].id : null }, { headers });
      }
      if (after !== null && !reportId.test(after)) return error("invalid_cursor", 400);
      if (queue !== null && queue !== "escalated") return error("invalid_queue", 400);
      const rows = await db.planningGroupReport.findMany({
        where: { reviewedAt: null, escalatedAt: queue === "escalated" ? { not: null } : null,
          ...(after !== null && { id: { gt: after } }) },
        select: { id: true, groupId: true, category: true, createdAt: true },
        orderBy: { id: "asc" }, take: pageSize + 1,
      });
      const reports = rows.slice(0, pageSize);
      return NextResponse.json({ reports, nextCursor: rows.length > pageSize ? reports[pageSize - 1].id : null }, { headers });
    }

    const payload = await readBoundedJson(request.body, 4096);
    if (payload.outcome === "too_large") return error("request_too_large", 413);
    if (payload.outcome === "ready" && (payload.body?.action === "suspend_group" || payload.body?.action === "resume_group")) {
      const { action, groupId, operationId, id, confirmed, expectedSuspendedAt } = payload.body;
      const suspending = action === "suspend_group";
      const observedTime = typeof expectedSuspendedAt === "string" ? new Date(expectedSuspendedAt) : null;
      if (confirmed !== true || typeof groupId !== "string" || !groupIdPattern.test(groupId) ||
          typeof operationId !== "string" || !uuid.test(operationId) ||
          (suspending ? typeof id !== "string" || !reportId.test(id) || expectedSuspendedAt !== undefined
            : id !== undefined || !observedTime || !Number.isFinite(+observedTime) || observedTime.toISOString() !== expectedSuspendedAt)) {
        return error("invalid_group_safety_action", 400);
      }
      const outcome = await changeGroupSuspension(db, {
        groupId, operationId: operationId.toLowerCase(), operatorSubject: user.id.toLowerCase(),
        reportId: suspending ? id : null, expectedSuspendedAt: observedTime,
      });
      if (outcome === "saved") return new NextResponse(null, { status: 204, headers });
      return outcome === "missing" ? error("group_or_report_unavailable", 404) : error("group_state_changed", 409);
    }
    if (payload.outcome !== "ready" || typeof payload.body?.id !== "string" ||
        !reportId.test(payload.body.id) || payload.body.confirmed !== true) return error("invalid_review", 400);
    const { id, action } = payload.body;
    if (action !== undefined && action !== "escalate" && action !== "resolve_escalation") {
      return error("invalid_review", 400);
    }
    const escalating = action === "escalate";
    const resolving = action === "resolve_escalation";
    const actor = user.id.toLowerCase();
    const written = await db.planningGroupReport.updateMany({
      where: { id, reviewedAt: null, escalatedAt: resolving ? { not: null } : null },
      data: escalating ? { escalatedAt: new Date(), escalatedBySubject: actor }
        : { reviewedAt: new Date(), reviewedBySubject: actor },
    });
    if (!written.count) {
      const existing = await db.planningGroupReport.findUnique({ where: { id },
        select: { reviewedBySubject: true, escalatedBySubject: true } });
      if (!existing) return error("report_not_found", 404);
      const sameAction = escalating ? existing.escalatedBySubject === actor
        : existing.reviewedBySubject === actor && Boolean(existing.escalatedBySubject) === resolving;
      if (!sameAction) return error("report_state_changed", 409);
    }
    return new NextResponse(null, { status: 204, headers });
  } catch {
    return error("review_unavailable", 500);
  }
}

export { handle as GET, handle as PATCH };
