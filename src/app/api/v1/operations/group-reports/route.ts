import { NextRequest, NextResponse } from "next/server";
import { readBoundedJson } from "@/lib/bounded-json";
import { db } from "@/lib/db";
import { groupReportReviewEnabled, isGroupReportOperator } from "@/lib/group-report-operators";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };
const reportId = /^[a-z0-9]{1,100}$/;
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
      if (after !== null && !reportId.test(after)) return error("invalid_cursor", 400);
      const rows = await db.planningGroupReport.findMany({
        where: { reviewedAt: null, ...(after !== null && { id: { gt: after } }) },
        select: { id: true, groupId: true, category: true, createdAt: true },
        orderBy: { id: "asc" }, take: pageSize + 1,
      });
      const reports = rows.slice(0, pageSize);
      return NextResponse.json({ reports, nextCursor: rows.length > pageSize ? reports[pageSize - 1].id : null }, { headers });
    }

    const payload = await readBoundedJson(request.body, 4096);
    if (payload.outcome === "too_large") return error("request_too_large", 413);
    if (payload.outcome !== "ready" || typeof payload.body?.id !== "string" ||
        !reportId.test(payload.body.id) || payload.body.confirmed !== true) return error("invalid_review", 400);
    const id = payload.body.id;
    const written = await db.planningGroupReport.updateMany({
      where: { id, reviewedAt: null },
      data: { reviewedAt: new Date(), reviewedBySubject: user.id },
    });
    if (!written.count) {
      const existing = await db.planningGroupReport.findUnique({ where: { id }, select: { reviewedBySubject: true } });
      if (!existing) return error("report_not_found", 404);
      if (existing.reviewedBySubject !== user.id.toLowerCase()) return error("report_already_reviewed", 409);
    }
    return new NextResponse(null, { status: 204, headers });
  } catch {
    return error("review_unavailable", 500);
  }
}

export { handle as GET, handle as PATCH };
