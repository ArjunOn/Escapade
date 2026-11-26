import { NextRequest, NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { createBudgetCommitment, listBudgetCommitments, parseCommitment } from "@/lib/budget-commitment";
import { db } from "@/lib/db";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

    const input = parseCommitment(await request.json().catch(() => null));
    if (!input) return NextResponse.json({ code: "invalid_commitment" }, { status: 400 });

    const actor = await resolveAppUser(db.user, user);
    if (!actor) return NextResponse.json({ code: "budget_not_found" }, { status: 404 });
    const { id } = await params;
    const result = await createBudgetCommitment(db, actor.id, id, input);
    if (result.outcome === "missing") return NextResponse.json({ code: "budget_not_found" }, { status: 404 });
    if (result.outcome === "slot_missing") return NextResponse.json({ code: "slot_not_found" }, { status: 404 });
    if (result.outcome === "slot_outside_period") return NextResponse.json({ code: "slot_outside_budget_period" }, { status: 409 });
    if (result.outcome === "conflict") return NextResponse.json({ code: "commitment_conflict" }, { status: 409 });
    return NextResponse.json({ commitment: result.commitment }, { status: result.created ? 201 : 200 });
  } catch {
    return NextResponse.json({ code: "commitment_unavailable" }, { status: 500 });
  }
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
    const after = request.nextUrl.searchParams.get("after");
    if (after !== null && !/^[A-Za-z0-9_-]{1,120}$/.test(after)) {
      return NextResponse.json({ code: "invalid_cursor" }, { status: 400 });
    }
    const actor = await resolveAppUser(db.user, user);
    const { id } = await params;
    const page = actor ? await listBudgetCommitments(db, actor.id, id, after) : null;
    return page ? NextResponse.json(page) : NextResponse.json({ code: "budget_not_found" }, { status: 404 });
  } catch {
    return NextResponse.json({ code: "commitment_unavailable" }, { status: 500 });
  }
}
