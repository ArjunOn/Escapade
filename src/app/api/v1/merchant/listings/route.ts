import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { merchantListingsEnabled } from "@/lib/merchant-listing-draft";
import { isAllowlistedOperator } from "@/lib/operator-subject";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };
const limit = 25;

export async function GET(request: NextRequest) {
  const error = (code: string, status: number) => NextResponse.json({ code }, { status, headers });
  if (!merchantListingsEnabled()) return error("not_found", 404);
  try {
    const client = await createServerSupabaseClient();
    const { data: { user }, error: authError } = await client.auth.getUser();
    if (!user || authError) return error("unauthorized", 401);
    if (request.headers.get("X-Escapade-Subject") !== user.id) return error("session_changed", 403);
    if (!isAllowlistedOperator(user.id, process.env.ESCAPADE_MERCHANT_LISTING_READER_SUBJECTS)) {
      return error("not_found", 404);
    }
    const after = request.nextUrl.searchParams.get("after");
    if (after !== null && !/^[a-z0-9]{1,100}$/.test(after)) return error("invalid_cursor", 400);
    const rows = await db.merchantListingDraft.findMany({
      where: { publishedAt: { not: null }, application: { status: "APPROVED" }, ...(after !== null && { id: { gt: after } }) },
      orderBy: { id: "asc" }, take: limit + 1, select: { id: true, title: true, description: true },
    });
    return NextResponse.json({ listings: rows.slice(0, limit),
      nextCursor: rows.length > limit ? rows[limit - 1].id : null }, { headers });
  } catch {
    return error("listings_unavailable", 500);
  }
}
