import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { canReadMerchantListings, listingCursorPattern, listPublishedMerchantListings, merchantListingsEnabled } from "@/lib/merchant-listing-draft";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: NextRequest) {
  const error = (code: string, status: number) => NextResponse.json({ code }, { status, headers });
  if (!merchantListingsEnabled()) return error("not_found", 404);
  try {
    const client = await createServerSupabaseClient();
    const { data: { user }, error: authError } = await client.auth.getUser();
    if (!user || authError) return error("unauthorized", 401);
    if (request.headers.get("X-Escapade-Subject") !== user.id) return error("session_changed", 403);
    if (!canReadMerchantListings(user.id)) {
      return error("not_found", 404);
    }
    const after = request.nextUrl.searchParams.get("after");
    if (after !== null && !listingCursorPattern.test(after)) return error("invalid_cursor", 400);
    return NextResponse.json(await listPublishedMerchantListings(db, after), { headers });
  } catch {
    return error("listings_unavailable", 500);
  }
}
