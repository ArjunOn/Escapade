import { NextRequest, NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { createBudgetPeriod, listBudgetPeriods, parseBudgetPeriod } from "@/lib/budget-period";
import { db } from "@/lib/db";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

    const input = parseBudgetPeriod(await request.json().catch(() => null));
    if (!input) return NextResponse.json({ code: "invalid_budget" }, { status: 400 });

    const actor = await resolveAppUser(db.user, user, true);
    if (!actor) return NextResponse.json({ code: "profile_unavailable" }, { status: 409 });
    const result = await createBudgetPeriod(db, actor.id, input);
    if (result.outcome === "conflict") return NextResponse.json({ code: "budget_already_exists" }, { status: 409 });
    return NextResponse.json({ budget: result.budget }, { status: result.created ? 201 : 200 });
  } catch {
    return NextResponse.json({ code: "budget_unavailable" }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
    const after = request.nextUrl.searchParams.get("after");
    if (after !== null && !/^[A-Za-z0-9_-]{1,120}$/.test(after)) {
      return NextResponse.json({ code: "invalid_cursor" }, { status: 400 });
    }

    const actor = await resolveAppUser(db.user, user);
    return NextResponse.json(actor ? await listBudgetPeriods(db, actor.id, after) : { budgets: [], nextCursor: null });
  } catch {
    return NextResponse.json({ code: "budget_unavailable" }, { status: 500 });
  }
}
