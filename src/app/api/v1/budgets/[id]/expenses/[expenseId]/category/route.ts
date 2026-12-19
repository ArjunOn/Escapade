import { NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { editExpenseCategory, parseExpenseCategoryEdit } from "@/lib/budget-settlement";
import { db } from "@/lib/db";
import { readBoundedJson } from "@/lib/bounded-json";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };
const error = (code: string, status: number) => NextResponse.json({ code }, { status, headers });

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string; expenseId: string }> }) {
  try {
    const auth = await createServerSupabaseClient();
    const { data: { user }, error: authError } = await auth.auth.getUser();
    if (authError || !user) return error("unauthorized", 401);
    if (request.headers.get("X-Escapade-Subject") !== user.id) return error("session_changed", 403);
    const payload = await readBoundedJson(request.body, 4096);
    if (payload.outcome === "too_large") return error("request_too_large", 413);
    const input = parseExpenseCategoryEdit(payload.outcome === "ready" ? payload.body : null);
    if (!input) return error("invalid_category_edit", 400);
    const owner = await resolveAppUser(db.user, user);
    if (!owner) return error("expense_not_found", 404);
    const { id, expenseId } = await params;
    const result = await editExpenseCategory(db, owner.id, id, expenseId, input);
    if (result === "missing") return error("expense_not_found", 404);
    if (result === "stale") return error("category_stale", 409);
    return new Response(null, { status: 204, headers });
  } catch {
    return error("category_unavailable", 500);
  }
}
