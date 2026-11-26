import { NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { getBudgetSummary } from "@/lib/budget-period";
import { db } from "@/lib/db";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

    const actor = await resolveAppUser(db.user, user);
    const { id } = await params;
    const budget = actor ? await getBudgetSummary(db, actor.id, id) : null;
    if (!budget) return NextResponse.json({ code: "budget_not_found" }, { status: 404 });
    return NextResponse.json({ budget });
  } catch {
    return NextResponse.json({ code: "budget_unavailable" }, { status: 500 });
  }
}
