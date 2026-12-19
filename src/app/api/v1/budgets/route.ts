import { privateJson } from "@/lib/private-response";
import { NextRequest } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { createBudgetPeriod, listBudgetPeriods, parseBudgetPeriod } from "@/lib/budget-period";
import { db } from "@/lib/db";
import { readBoundedJson } from "@/lib/bounded-json";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return privateJson({ code: "unauthorized" }, { status: 401 });

    const payload = await readBoundedJson(request.body, 4096);
    if (payload.outcome === "too_large") return privateJson({ code: "request_too_large" }, { status: 413 });
    const input = parseBudgetPeriod(payload.outcome === "ready" ? payload.body : null);
    if (!input) return privateJson({ code: "invalid_budget" }, { status: 400 });

    const actor = await resolveAppUser(db.user, user, true);
    if (!actor) return privateJson({ code: "profile_unavailable" }, { status: 409 });
    const result = await createBudgetPeriod(db, actor.id, input);
    if (result.outcome === "conflict") return privateJson({ code: "budget_already_exists" }, { status: 409 });
    return privateJson({ budget: result.budget }, { status: result.created ? 201 : 200 });
  } catch {
    return privateJson({ code: "budget_unavailable" }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return privateJson({ code: "unauthorized" }, { status: 401 });
    const after = request.nextUrl.searchParams.get("after");
    if (after !== null && !/^[A-Za-z0-9_-]{1,120}$/.test(after)) {
      return privateJson({ code: "invalid_cursor" }, { status: 400 });
    }

    const actor = await resolveAppUser(db.user, user);
    return privateJson(actor ? await listBudgetPeriods(db, actor.id, after) : { budgets: [], nextCursor: null });
  } catch {
    return privateJson({ code: "budget_unavailable" }, { status: 500 });
  }
}
