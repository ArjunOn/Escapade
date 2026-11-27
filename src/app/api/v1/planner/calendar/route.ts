import { NextRequest, NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { db } from "@/lib/db";
import { renderPlannerCalendar } from "@/lib/planner-calendar";
import { parsePlannerRange } from "@/lib/planner-slots";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
    const expectedSubject = request.headers.get("X-Escapade-Subject");
    if (expectedSubject !== null && expectedSubject !== user.id) {
      return NextResponse.json({ code: "session_changed" }, { status: 403 });
    }
    const range = parsePlannerRange(request.nextUrl.searchParams);
    if (!range || range.after !== null) return NextResponse.json({ code: "invalid_range" }, { status: 400 });
    const actor = await resolveAppUser(db.user, user);
    const limit = 1000;
    const slots = actor ? await db.plannerSlot.findMany({
      where: { userId: actor.id, cancelledAt: null, startsAt: { lt: range.to }, endsAt: { gt: range.from } },
      select: { id: true, title: true, startsAt: true, endsAt: true },
      orderBy: [{ startsAt: "asc" }, { id: "asc" }],
      take: limit + 1,
    }) : [];
    if (!slots.length) return NextResponse.json({ code: "calendar_empty" }, { status: 404 });
    if (slots.length > limit) return NextResponse.json({ code: "calendar_too_large" }, { status: 422 });
    return new Response(renderPlannerCalendar(slots, new Date()), {
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": 'attachment; filename="escapade-planner.ics"',
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json({ code: "calendar_unavailable" }, { status: 500 });
  }
}
