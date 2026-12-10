import { NextRequest, NextResponse } from "next/server";
import { readBoundedJson } from "@/lib/bounded-json";
import { db } from "@/lib/db";
import { isMerchantReviewer, merchantReviewEnabled } from "@/lib/merchant-application";
import { merchantDraftFields, merchantDraftsEnabled } from "@/lib/merchant-listing-draft";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };
const idPattern = /^[a-z0-9]{1,100}$/;
const limit = 25;

async function handle(request: NextRequest) {
  const error = (code: string, status: number) => NextResponse.json({ code }, { status, headers });
  if (!merchantDraftsEnabled() || !merchantReviewEnabled()) return error("not_found", 404);
  try {
    const client = await createServerSupabaseClient();
    const { data: { user }, error: authError } = await client.auth.getUser();
    if (!user || authError) return error("unauthorized", 401);
    if (request.headers.get("X-Escapade-Subject") !== user.id) return error("session_changed", 403);
    if (!isMerchantReviewer(user.id)) return error("not_found", 404);
    const eligible = {
      application: { status: "APPROVED" as const, user: { authUserId: { not: user.id } } },
      withdrawnAt: null,
    };

    if (request.method === "GET") {
      const after = request.nextUrl.searchParams.get("after");
      if (after !== null && !idPattern.test(after)) return error("invalid_cursor", 400);
      const rows = await db.merchantListingDraft.findMany({
        where: { ...eligible, submittedRevision: { not: null }, reviewDecision: null,
          ...(after !== null && { id: { gt: after } }) },
        orderBy: { id: "asc" }, take: limit + 1, select: merchantDraftFields,
      });
      return NextResponse.json({ drafts: rows.slice(0, limit),
        nextCursor: rows.length > limit ? rows[limit - 1].id : null }, { headers });
    }

    const payload = await readBoundedJson(request.body, 4096);
    if (payload.outcome === "too_large") return error("request_too_large", 413);
    if (payload.outcome !== "ready" || !payload.body || typeof payload.body !== "object") return error("invalid_review", 400);
    const { id, revision, decision, confirmed } = payload.body;
    if (typeof id !== "string" || !idPattern.test(id) || confirmed !== true ||
        !Number.isInteger(revision) || revision < 0 || revision > 2147483647 ||
        (decision !== "APPROVED" && decision !== "DECLINED")) return error("invalid_review", 400);
    const reviewer = user.id.toLowerCase();
    const where = { ...eligible, id };
    const written = await db.merchantListingDraft.updateMany({
      where: { ...where, submittedRevision: revision, reviewDecision: null },
      data: { reviewDecision: decision, reviewedAt: new Date(), reviewedBySubject: reviewer },
    });
    if (!written.count) {
      const existing = await db.merchantListingDraft.findFirst({
        where, select: { submittedRevision: true, reviewDecision: true, reviewedBySubject: true },
      });
      if (!existing) return error("not_found", 404);
      if (existing.submittedRevision !== revision || existing.reviewDecision !== decision ||
          existing.reviewedBySubject !== reviewer) return error("draft_state_changed", 409);
    }
    return new NextResponse(null, { status: 204, headers });
  } catch {
    return error("review_unavailable", 500);
  }
}

export { handle as GET, handle as PATCH };
