import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { resolveAppUser } from "@/lib/app-identity";
import { Prisma } from "@prisma/client";
import { parseGoalPatch } from "@/lib/api-mutation-input";
import { db } from "@/lib/db";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const headers = { "Cache-Control": "private, no-store" };
  const supabase = await createServerSupabaseClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers });
  const subject = req.headers.get("X-Escapade-Subject");
  if (subject !== null && subject !== user.id) {
    return NextResponse.json({ code: "session_changed" }, { status: 403, headers });
  }

  const { id } = await params;
  try {
    const input = parseGoalPatch(await req.json().catch(() => null));
    if (!input) return NextResponse.json({ error: "Invalid goal changes" }, { status: 400, headers });
    const actor = await resolveAppUser(db.user, user);
    if (!actor) {
      return NextResponse.json({ error: "Not found" }, { status: 404, headers });
    }
    const { expectedCurrentValue, ...changes } = input;
    const owned = { id, userId: actor.id };
    if (expectedCurrentValue !== undefined) {
      const updated = await db.goal.updateManyAndReturn({
        where: { ...owned, syncedCompletion: false, currentValue: expectedCurrentValue, status: "active" },
        data: changes,
      });
      if (updated[0]) return NextResponse.json({ goal: updated[0] }, { headers });
      const current = await db.goal.findFirst({ where: { ...owned, syncedCompletion: false }, select: { id: true } });
      return current ? NextResponse.json({ code: "goal_progress_changed" }, { status: 409, headers })
        : NextResponse.json({ error: "Not found" }, { status: 404, headers });
    }
    const updated = await db.goal.update({
      where: { ...owned,
        ...((changes.currentValue !== undefined || changes.status !== undefined) && { syncedCompletion: false }) },
      data: changes,
    });
    return NextResponse.json({ goal: updated }, { headers });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2025") {
      return NextResponse.json({ error: "Not found" }, { status: 404, headers });
    }
    console.error("PATCH /api/goals/[id] error:", e);
    return NextResponse.json({ error: "Failed to update goal" }, { status: 500, headers });
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createServerSupabaseClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  try {
    const actor = await resolveAppUser(db.user, user);
    if (!actor) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    await db.goal.delete({ where: { id, userId: actor.id } });
    return NextResponse.json({ success: true });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2025") {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    console.error("DELETE /api/goals/[id] error:", e);
    return NextResponse.json({ error: "Failed to delete goal" }, { status: 500 });
  }
}
