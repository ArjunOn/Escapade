import { NextRequest, NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { parseSettlement, settleBudgetCommitment } from "@/lib/budget-settlement";
import { db } from "@/lib/db";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

    const input = parseSettlement(await request.json().catch(() => null));
    if (!input) return NextResponse.json({ code: "invalid_settlement" }, { status: 400 });
    const actor = await resolveAppUser(db.user, user);
    if (!actor) return NextResponse.json({ code: "commitment_not_found" }, { status: 404 });

    const { id } = await params;
    const result = await settleBudgetCommitment(db, actor.id, id, input);
    switch (result.outcome) {
      case "missing": return NextResponse.json({ code: "commitment_not_found" }, { status: 404 });
      case "outside_period": return NextResponse.json({ code: "outside_budget_period" }, { status: 400 });
      case "cancelled": return NextResponse.json({ code: "commitment_cancelled" }, { status: 409 });
      case "conflict": return NextResponse.json({ code: "commitment_already_settled" }, { status: 409 });
      case "settled": return NextResponse.json({ expense: result.expense }, { status: result.created ? 201 : 200 });
    }
  } catch {
    return NextResponse.json({ code: "settlement_unavailable" }, { status: 500 });
  }
}
