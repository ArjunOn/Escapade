import { NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { cancelBudgetCommitment } from "@/lib/budget-commitment";
import { db } from "@/lib/db";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string; commitmentId: string }> }) {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
    const actor = await resolveAppUser(db.user, user);
    const { id, commitmentId } = await params;
    const result = actor ? await cancelBudgetCommitment(db, actor.id, id, commitmentId) : "missing";
    if (result === "missing") return NextResponse.json({ code: "commitment_not_found" }, { status: 404 });
    if (result === "settled") return NextResponse.json({ code: "commitment_already_settled" }, { status: 409 });
    return new NextResponse(null, { status: 204 });
  } catch {
    return NextResponse.json({ code: "commitment_unavailable" }, { status: 500 });
  }
}
