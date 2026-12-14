import { NextRequest, NextResponse } from "next/server";

/**
 * GET /api/calendar?token=ACCESS_TOKEN&days=14
 * Proxy to Google Calendar API. Access token obtained client-side via Google Identity Services.
 * Fetches events from the user's primary calendar.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const token = searchParams.get("token");
  const days  = parseInt(searchParams.get("days") || "14");

  if (!token) {
    return NextResponse.json({ error: "Missing token" }, { status: 400 });
  }

  const now      = new Date();
  const future   = new Date();
  future.setDate(future.getDate() + days);

  const url = new URL("https://www.googleapis.com/calendar/v3/calendars/primary/events");
  url.searchParams.set("timeMin",      now.toISOString());
  url.searchParams.set("timeMax",      future.toISOString());
  url.searchParams.set("singleEvents", "true");
  url.searchParams.set("orderBy",      "startTime");
  url.searchParams.set("maxResults",   "50");

  try {
    const res = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      return NextResponse.json({ error: "Google Calendar API error", detail: err }, { status: res.status });
    }

    const data = await res.json();

    // Normalize to the shape the planner expects
    const events = (data.items || []).map((item: any) => ({
      id:       item.id,
      title:    item.summary || "(No title)",
      date:     (item.start?.dateTime || item.start?.date || "").slice(0, 10),
      startTime:(item.start?.dateTime || "").slice(11, 16) || "00:00",
      endTime:  (item.end?.dateTime   || "").slice(11, 16) || "00:00",
      location: item.location || null,
      description: item.description || null,
      isAllDay: !!item.start?.date && !item.start?.dateTime,
      htmlLink: item.htmlLink,
      source:   "google_calendar",
    }));

    return NextResponse.json({ events, count: events.length });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
