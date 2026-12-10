import { NextRequest, NextResponse } from "next/server";
import { readBoundedJson } from "@/lib/bounded-json";
import { db } from "@/lib/db";
import { merchantApplicationFields, merchantOnboardingEnabled } from "@/lib/merchant-application";
import { isAllowlistedOperator } from "@/lib/operator-subject";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };
const idPattern = /^[a-z0-9]{1,100}$/;
const limit = 25;

async function handle(request: NextRequest) {
  const error = (code: string, status: number) => NextResponse.json({ code }, { status, headers });
  if (!merchantOnboardingEnabled() || process.env.ESCAPADE_MERCHANT_REVIEW_ENABLED !== "true") return error("not_found", 404);
  try {
    const client = await createServerSupabaseClient();
    const { data: { user }, error: authError } = await client.auth.getUser();
    if (!user || authError) return error("unauthorized", 401);
    if (request.headers.get("X-Escapade-Subject") !== user.id) return error("session_changed", 403);
    if (!isAllowlistedOperator(user.id, process.env.ESCAPADE_MERCHANT_REVIEW_SUBJECTS)) return error("not_found", 404);
    const otherApplicant = { user: { authUserId: { not: user.id } } };

    if (request.method === "GET") {
      const after = request.nextUrl.searchParams.get("after");
      if (after !== null && !idPattern.test(after)) return error("invalid_cursor", 400);
      const rows = await db.merchantApplication.findMany({
        where: { ...otherApplicant, status: "PENDING", ...(after !== null && { id: { gt: after } }) },
        orderBy: { id: "asc" }, take: limit + 1, select: merchantApplicationFields,
      });
      return NextResponse.json({ applications: rows.slice(0, limit),
        nextCursor: rows.length > limit ? rows[limit - 1].id : null }, { headers });
    }

    const payload = await readBoundedJson(request.body, 4096);
    if (payload.outcome === "too_large") return error("request_too_large", 413);
    if (payload.outcome !== "ready" || !payload.body || typeof payload.body !== "object") return error("invalid_review", 400);
    const { id, status, confirmed } = payload.body;
    if (typeof id !== "string" || !idPattern.test(id) ||
        (status !== "APPROVED" && status !== "DECLINED") || confirmed !== true) return error("invalid_review", 400);
    const subject = user.id.toLowerCase();
    const written = await db.merchantApplication.updateMany({
      where: { id, ...otherApplicant, status: "PENDING" },
      data: { status, reviewedAt: new Date(), reviewedBySubject: subject },
    });
    if (!written.count) {
      const existing = await db.merchantApplication.findFirst({
        where: { id, ...otherApplicant }, select: { status: true, reviewedBySubject: true },
      });
      if (!existing) return error("application_not_found", 404);
      if (existing.status !== status || existing.reviewedBySubject !== subject) return error("application_state_changed", 409);
    }
    return new NextResponse(null, { status: 204, headers });
  } catch {
    return error("application_unavailable", 500);
  }
}

export { handle as GET, handle as PATCH };
