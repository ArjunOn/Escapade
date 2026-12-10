import { NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { readBoundedJson } from "@/lib/bounded-json";
import { db } from "@/lib/db";
import { merchantApplicationFields, merchantOnboardingEnabled, parseBusinessName, saveMerchantApplication } from "@/lib/merchant-application";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };

async function handle(request: Request) {
  const error = (code: string, status: number) => NextResponse.json({ code }, { status, headers });
  if (!merchantOnboardingEnabled()) return error("not_found", 404);
  try {
    const client = await createServerSupabaseClient();
    const { data: { user }, error: authError } = await client.auth.getUser();
    if (!user || authError) return error("unauthorized", 401);
    if (request.headers.get("X-Escapade-Subject") !== user.id) return error("session_changed", 403);
    if (request.method === "GET") {
      const actor = await resolveAppUser(db.user, user);
      const application = actor ? await db.merchantApplication.findUnique({
        where: { userId: actor.id }, select: merchantApplicationFields,
      }) : null;
      return NextResponse.json({ application }, { headers });
    }
    const payload = await readBoundedJson(request.body, 4096);
    if (payload.outcome === "too_large") return error("request_too_large", 413);
    const businessName = payload.outcome === "ready" && parseBusinessName(payload.body?.businessName);
    if (!businessName || payload.outcome !== "ready" || payload.body?.confirmed !== true) return error("invalid_application", 400);
    const actor = await resolveAppUser(db.user, user, true);
    if (!actor) return error("profile_unavailable", 409);
    const result = await saveMerchantApplication(db, actor.id, businessName);
    return result ? NextResponse.json({ application: result.application }, { status: result.created ? 201 : 200, headers })
      : error("application_exists", 409);
  } catch {
    return error("application_unavailable", 500);
  }
}

export { handle as GET, handle as POST };
