import { NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { getBudgetExpenseCategories, getBudgetSpendingPace, getBudgetSummary } from "@/lib/budget-period";
import { db } from "@/lib/db";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

    const actor = await resolveAppUser(db.user, user);
    const { id } = await params;
    const snapshot = actor ? await db.$transaction(async tx => {
      const now = new Date();
      const budget = await getBudgetSummary(tx, actor.id, id);
      if (!budget) return null;
      const pace = await getBudgetSpendingPace(tx, actor.id, id, now);
      const categories = await getBudgetExpenseCategories(tx, actor.id, id);
      return { budget, pace, categories };
    }, { isolationLevel: "RepeatableRead" }) : null;
    if (!snapshot) return NextResponse.json({ code: "budget_not_found" }, { status: 404 });
    return NextResponse.json(snapshot, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ code: "budget_unavailable" }, { status: 500 });
  }
}
