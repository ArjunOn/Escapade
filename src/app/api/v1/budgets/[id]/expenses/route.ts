import { NextRequest, NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { listBudgetExpenses, parseDirectExpense, parseSettlement, recordDirectExpense, settleBudgetCommitment, validExpenseCategory } from "@/lib/budget-settlement";
import { db } from "@/lib/db";
import { readBoundedJson } from "@/lib/bounded-json";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
    const expectedSubject = request.headers.get("X-Escapade-Subject");
    if (expectedSubject !== null && expectedSubject !== user.id) {
      return NextResponse.json({ code: "session_changed" }, { status: 403 });
    }
    const after = request.nextUrl.searchParams.get("after");
    if (after !== null && !/^[a-zA-Z0-9_-]{1,120}$/.test(after)) {
      return NextResponse.json({ code: "invalid_cursor" }, { status: 400 });
    }
    const category = request.nextUrl.searchParams.get("category");
    if (request.nextUrl.searchParams.getAll("category").length > 1 || (category !== null && !validExpenseCategory(category))) {
      return NextResponse.json({ code: "invalid_category" }, { status: 400 });
    }
    const filter = category === null ? undefined : category.trim() || null;
    const actor = await resolveAppUser(db.user, user);
    const { id } = await params;
    const result = actor ? await listBudgetExpenses(db, actor.id, id, after, filter) : { outcome: "missing" } as const;
    if (result.outcome === "missing") return NextResponse.json({ code: "budget_not_found" }, { status: 404 });
    if (result.outcome === "invalid_cursor") return NextResponse.json({ code: "invalid_cursor" }, { status: 400 });
    return NextResponse.json({ expenses: result.expenses, nextCursor: result.nextCursor },
      { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ code: "expenses_unavailable" }, { status: 500 });
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
    const expectedSubject = request.headers.get("X-Escapade-Subject");
    if (expectedSubject !== null && expectedSubject !== user.id) {
      return NextResponse.json({ code: "session_changed" }, { status: 403 });
    }

    const payload = await readBoundedJson(request.body, 16 * 1024);
    if (payload.outcome === "too_large") return NextResponse.json({ code: "request_too_large" }, { status: 413 });
    const body = payload.outcome === "ready" ? payload.body : null;
    if (body && Object.hasOwn(body, "operationId")) {
      const input = parseDirectExpense(body);
      if (!input) return NextResponse.json({ code: "invalid_expense" }, { status: 400 });
      const actor = await resolveAppUser(db.user, user);
      const { id } = await params;
      const result = actor ? await recordDirectExpense(db, actor.id, id, input) : { outcome: "missing" } as const;
      switch (result.outcome) {
        case "missing": return NextResponse.json({ code: "budget_not_found" }, { status: 404 });
        case "outside_period": return NextResponse.json({ code: "outside_budget_period" }, { status: 400 });
        case "conflict": return NextResponse.json({ code: "expense_key_conflict" }, { status: 409 });
        case "recorded": return NextResponse.json({ expense: result.expense }, { status: result.created ? 201 : 200 });
      }
    }
    const input = parseSettlement(body);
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
