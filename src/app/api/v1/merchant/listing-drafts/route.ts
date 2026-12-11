import { NextRequest, NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { readBoundedJson } from "@/lib/bounded-json";
import { db } from "@/lib/db";
import { editMerchantDraft, listMerchantDrafts, merchantDraftsEnabled, merchantListingsEnabled, parseMerchantDraft, saveMerchantDraft, setMerchantListingPublication, submitMerchantDraft } from "@/lib/merchant-listing-draft";
import { operatorSubjectPattern } from "@/lib/operator-subject";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };
const idPattern = /^[a-z0-9]{1,100}$/;

async function handle(request: NextRequest) {
  const error = (code: string, status: number) => NextResponse.json({ code }, { status, headers });
  if (!merchantDraftsEnabled()) return error("not_found", 404);
  try {
    const client = await createServerSupabaseClient();
    const { data: { user }, error: authError } = await client.auth.getUser();
    if (!user || authError) return error("unauthorized", 401);
    if (request.headers.get("X-Escapade-Subject") !== user.id) return error("session_changed", 403);
    const actor = await resolveAppUser(db.user, user);
    if (request.method === "GET") {
      const after = request.nextUrl.searchParams.get("after");
      if (after !== null && !idPattern.test(after)) return error("invalid_cursor", 400);
      return NextResponse.json(actor ? await listMerchantDrafts(db, actor.id, after) : { drafts: [], nextCursor: null }, { headers });
    }
    const payload = await readBoundedJson(request.body, 16 * 1024);
    if (payload.outcome === "too_large") return error("request_too_large", 413);
    if (payload.outcome !== "ready" || !payload.body || typeof payload.body !== "object") return error("invalid_draft", 400);
    if (!actor) return error("draft_unavailable", 404);

    if (request.method === "DELETE") {
      const { id, confirmed } = payload.body;
      if (typeof id !== "string" || !idPattern.test(id) || confirmed !== true) return error("invalid_withdrawal", 400);
      const where = { id, application: { userId: actor.id } };
      const withdrawn = await db.merchantListingDraft.updateMany({
        where: { ...where, withdrawnAt: null },
        data: { title: "", description: "", referralUrl: null, withdrawnAt: new Date(), creationFingerprint: null, lastEditId: null, submittedRevision: null,
          reviewDecision: null, reviewedAt: null, reviewedBySubject: null, publishedAt: null },
      });
      if (!withdrawn.count && !await db.merchantListingDraft.findFirst({ where, select: { id: true } })) {
        return error("draft_unavailable", 404);
      }
      return new NextResponse(null, { status: 204, headers });
    }

    if (request.method === "PATCH" && payload.body.action === "publication") {
      if (!merchantListingsEnabled()) return error("not_found", 404);
      const { id, confirmed, revision, version, published } = payload.body;
      if (confirmed !== true || typeof published !== "boolean" || typeof id !== "string" || !idPattern.test(id) ||
          !Number.isInteger(revision) || revision < 0 || revision > 2147483647 ||
          !Number.isInteger(version) || version < 0 || version >= 2147483647) {
        return error("invalid_publication", 400);
      }
      const result = await setMerchantListingPublication(db, actor.id, { id, revision, version, published });
      if (result.outcome === "saved") return NextResponse.json({ draft: result.draft }, { headers });
      return result.outcome === "conflict" ? error("draft_state_changed", 409) : error("draft_unavailable", 404);
    }

    if (request.method === "PATCH" && payload.body.action === "submit") {
      const { id, confirmed, expectedRevision } = payload.body;
      if (confirmed !== true || typeof id !== "string" || !idPattern.test(id) ||
          !Number.isInteger(expectedRevision) || expectedRevision < 0 || expectedRevision > 2147483647) {
        return error("invalid_submission", 400);
      }
      const result = await submitMerchantDraft(db, actor.id, id, expectedRevision);
      if (result.outcome === "submitted") return NextResponse.json({ draft: result.draft }, { headers });
      return result.outcome === "conflict" ? error("draft_state_changed", 409) : error("draft_unavailable", 404);
    }

    const input = parseMerchantDraft(payload.body);
    const { operationId } = payload.body;
    if (!input || typeof operationId !== "string" || !operatorSubjectPattern.test(operationId)) return error("invalid_draft", 400);
    if (request.method === "PATCH") {
      const { id, expectedRevision } = payload.body;
      if (typeof id !== "string" || !idPattern.test(id) ||
          !Number.isInteger(expectedRevision) || expectedRevision < 0 || expectedRevision >= 2147483647) {
        return error("invalid_draft_revision", 400);
      }
      const result = await editMerchantDraft(db, actor.id, id, { ...input, expectedRevision, editId: operationId.toLowerCase() });
      if (result.outcome === "unavailable") return error("draft_unavailable", 404);
      if (result.outcome === "conflict") return error("draft_state_changed", 409);
      return NextResponse.json({ draft: result.draft }, { headers });
    }
    const result = await saveMerchantDraft(db, actor.id, operationId.toLowerCase(), input);
    if (result.outcome === "unavailable") return error("draft_unavailable", 404);
    if (result.outcome === "conflict") return error("draft_key_conflict", 409);
    return NextResponse.json({ draft: result.draft }, { status: result.created ? 201 : 200, headers });
  } catch {
    return error("draft_unavailable", 500);
  }
}

export { handle as GET, handle as POST, handle as PATCH, handle as DELETE };
