import { NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { listActiveBudgetSummaries } from "@/lib/budget-period";
import { db } from "@/lib/db";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return NextResponse.json({ code: "unauthorized" }, { status: 401, headers });
    if (request.headers.get("X-Escapade-Subject") !== user.id) {
      return NextResponse.json({ code: "session_changed" }, { status: 403, headers });
    }
    const actor = await resolveAppUser(db.user, user);
    const result = actor ? await listActiveBudgetSummaries(db, actor.id) : { budgets: [], hasMore: false };
    return NextResponse.json(result, { headers });
  } catch {
    return NextResponse.json({ code: "budget_unavailable" }, { status: 500, headers });
  }
}
