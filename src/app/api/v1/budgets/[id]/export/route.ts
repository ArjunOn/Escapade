import { NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { db } from "@/lib/db";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const client = await createServerSupabaseClient();
    const { data: { user }, error } = await client.auth.getUser();
    if (error || !user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
    const expected = request.headers.get("X-Escapade-Subject");
    if (expected !== null && expected !== user.id) {
      return NextResponse.json({ code: "session_changed" }, { status: 403 });
    }
    const owner = await resolveAppUser(db.user, user);
    const { id } = await params;
    const limit = 5000;
    const ledger = owner ? await db.$transaction(tx => tx.budgetPeriod.findFirst({
      where: { id, userId: owner.id },
      select: {
        currency: true, startsAt: true, endsAt: true, limitMinor: true,
        expenses: {
          take: limit + 1, orderBy: [{ occurredAt: "asc" }, { id: "asc" }],
          select: { id: true, amountMinor: true, occurredAt: true, description: true, category: true, commitmentId: true },
        },
        commitments: {
          take: limit + 1, orderBy: { id: "asc" },
          select: { id: true, amountMinor: true, cancelledAt: true },
        },
      },
    }), { isolationLevel: "RepeatableRead" }) : null;
    if (!ledger) return NextResponse.json({ code: "budget_not_found" }, { status: 404 });
    if (ledger.expenses.length > limit || ledger.commitments.length > limit) {
      return NextResponse.json({ code: "export_too_large" }, { status: 422 });
    }
    const { expenses, commitments, limitMinor, ...period } = ledger;
    return NextResponse.json({
      version: 1, period: { ...period, limitMinor: limitMinor.toString() },
      expenses: expenses.map(row => ({ ...row, amountMinor: row.amountMinor.toString() })),
      commitments: commitments.map(row => ({ ...row, amountMinor: row.amountMinor.toString() })),
    }, { headers: {
      "Content-Disposition": 'attachment; filename="escapade-budget.json"',
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    } });
  } catch {
    return NextResponse.json({ code: "export_unavailable" }, { status: 500 });
  }
}
