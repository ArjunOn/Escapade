import { privateJson } from "@/lib/private-response";
import { NextRequest } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { createBudgetCommitment, listBudgetCommitments, parseCommitment } from "@/lib/budget-commitment";
import { db } from "@/lib/db";
import { readBoundedJson } from "@/lib/bounded-json";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return privateJson({ code: "unauthorized" }, { status: 401 });

    const payload = await readBoundedJson(request.body, 4096);
    if (payload.outcome === "too_large") return privateJson({ code: "request_too_large" }, { status: 413 });
    const input = parseCommitment(payload.outcome === "ready" ? payload.body : null);
    if (!input) return privateJson({ code: "invalid_commitment" }, { status: 400 });

    const actor = await resolveAppUser(db.user, user);
    if (!actor) return privateJson({ code: "budget_not_found" }, { status: 404 });
    const { id } = await params;
    const result = await createBudgetCommitment(db, actor.id, id, input);
    if (result.outcome === "missing") return privateJson({ code: "budget_not_found" }, { status: 404 });
    if (result.outcome === "slot_missing") return privateJson({ code: "slot_not_found" }, { status: 404 });
    if (result.outcome === "slot_outside_period") return privateJson({ code: "slot_outside_budget_period" }, { status: 409 });
    if (result.outcome === "conflict") return privateJson({ code: "commitment_conflict" }, { status: 409 });
    return privateJson({ commitment: result.commitment }, { status: result.created ? 201 : 200 });
  } catch {
    return privateJson({ code: "commitment_unavailable" }, { status: 500 });
  }
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return privateJson({ code: "unauthorized" }, { status: 401 });
    const after = request.nextUrl.searchParams.get("after");
    if (after !== null && !/^[A-Za-z0-9_-]{1,120}$/.test(after)) {
      return privateJson({ code: "invalid_cursor" }, { status: 400 });
    }
    const actor = await resolveAppUser(db.user, user);
    const { id } = await params;
    const page = actor ? await listBudgetCommitments(db, actor.id, id, after) : null;
    return page ? privateJson(page) : privateJson({ code: "budget_not_found" }, { status: 404 });
  } catch {
    return privateJson({ code: "commitment_unavailable" }, { status: 500 });
  }
}
