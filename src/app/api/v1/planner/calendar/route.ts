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
    const reminder = request.nextUrl.searchParams.getAll("reminderMinutes");
    if (reminder.length && (busyOnly || reminder.length > 1 || !/^(?:15|30|60)$/.test(reminder[0]))) {
      return NextResponse.json({ code: "invalid_calendar_reminder" }, { status: 400 });
    }
    const reminderMinutes = reminder.length ? Number(reminder[0]) : undefined;
    const actor = await resolveAppUser(db.user, user);
    const limit = 1000;
    const slots = actor ? await db.plannerSlot.findMany({
      where: { userId: actor.id, cancelledAt: null, startsAt: { lt: range.to }, endsAt: { gt: range.from } },
      select: { id: !busyOnly, title: !busyOnly, startsAt: true, endsAt: true, completedAt: reminderMinutes !== undefined },
      orderBy: [{ startsAt: "asc" }, { id: "asc" }],
      take: limit + 1,
    }) : [];
    if (!slots.length) return NextResponse.json({ code: "calendar_empty" }, { status: 404 });
    if (slots.length > limit) return NextResponse.json({ code: "calendar_too_large" }, { status: 422 });
    const exportedAt = new Date();
    const calendar = busyOnly ? renderPlannerBusyCalendar(slots, range, exportedAt)
      : renderPlannerCalendar(slots, exportedAt, reminderMinutes);
    if (!calendar) return NextResponse.json({ code: "calendar_empty" }, { status: 404 });
    const filename = busyOnly ? "escapade-busy-times.ics"
      : reminderMinutes ? "escapade-planner-reminders.ics" : "escapade-planner.ics";
    return new Response(calendar, {
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": 'attachment; filename="' + filename + '"',
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json({ code: "calendar_unavailable" }, { status: 500 });
  }
}
