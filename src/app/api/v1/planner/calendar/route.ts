import { NextRequest, NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { db } from "@/lib/db";
import { renderPlannerBusyCalendar, renderPlannerCalendar } from "@/lib/planner-calendar";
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
    const mode = request.nextUrl.searchParams.get("mode");
    if (request.nextUrl.searchParams.getAll("mode").length > 1 || (mode !== null && mode !== "busy")) {
      return NextResponse.json({ code: "invalid_calendar_mode" }, { status: 400 });
    }
    const busyOnly = mode === "busy";
    const actor = await resolveAppUser(db.user, user);
    const limit = 1000;
    const slots = actor ? await db.plannerSlot.findMany({
      where: { userId: actor.id, cancelledAt: null, startsAt: { lt: range.to }, endsAt: { gt: range.from } },
      select: { id: !busyOnly, title: !busyOnly, startsAt: true, endsAt: true },
      orderBy: [{ startsAt: "asc" }, { id: "asc" }],
      take: limit + 1,
    }) : [];
    if (!slots.length) return NextResponse.json({ code: "calendar_empty" }, { status: 404 });
    if (slots.length > limit) return NextResponse.json({ code: "calendar_too_large" }, { status: 422 });
    const exportedAt = new Date();
    const calendar = busyOnly ? renderPlannerBusyCalendar(slots, range, exportedAt) : renderPlannerCalendar(slots, exportedAt);
    if (!calendar) return NextResponse.json({ code: "calendar_empty" }, { status: 404 });
    return new Response(calendar, {
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": busyOnly
          ? 'attachment; filename="escapade-busy-times.ics"' : 'attachment; filename="escapade-planner.ics"',
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json({ code: "calendar_unavailable" }, { status: 500 });
  }
}
