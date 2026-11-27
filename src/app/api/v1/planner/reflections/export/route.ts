import { NextRequest, NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { db } from "@/lib/db";
import { parsePlannerRange } from "@/lib/planner-slots";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
    if (request.headers.get("X-Escapade-Subject") !== user.id) {
      return NextResponse.json({ code: "session_changed" }, { status: 403 });
    }
    const range = parsePlannerRange(request.nextUrl.searchParams);
    if (!range || range.after !== null) return NextResponse.json({ code: "invalid_range" }, { status: 400 });
    const owner = await resolveAppUser(db.user, user);
    const limit = 1000;
    const reflections = owner ? await db.plannerSlot.findMany({
      where: { userId: owner.id, startsAt: { lt: range.to }, endsAt: { gt: range.from },
        completedAt: { not: null }, reflection: { not: null } },
      select: { title: true, startsAt: true, endsAt: true, timeZone: true, completedAt: true, reflection: true },
      orderBy: [{ startsAt: "asc" }, { id: "asc" }], take: limit + 1,
    }) : [];
    if (reflections.length > limit) return NextResponse.json({ code: "export_too_large" }, { status: 422 });
    return NextResponse.json({ version: 1, reflections }, { headers: {
      "Content-Disposition": 'attachment; filename="escapade-reflections.json"',
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    } });
  } catch {
    return NextResponse.json({ code: "export_unavailable" }, { status: 500 });
  }
}
