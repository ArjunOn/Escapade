import { NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { db } from "@/lib/db";
import { applyItinerary, parseItineraryApproval } from "@/lib/itinerary-approval";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
    const expectedSubject = request.headers.get("X-Escapade-Subject");
    if (expectedSubject !== null && expectedSubject !== user.id) {
      return NextResponse.json({ code: "session_changed" }, { status: 403 });
    }
    const input = parseItineraryApproval(await request.json().catch(() => null));
    if (!input) return NextResponse.json({ code: "invalid_itinerary" }, { status: 400 });
    const actor = await resolveAppUser(db.user, user);
    const result = actor ? await applyItinerary(db, actor.id, input, new Date()) : { outcome: "missing" } as const;
    if (result.outcome === "missing") return NextResponse.json({ code: "budget_not_found" }, { status: 404 });
    if (result.outcome !== "saved") return NextResponse.json({ code: "itinerary_" + result.outcome }, { status: 409 });
    return NextResponse.json({ saved: true }, { status: result.created ? 201 : 200 });
  } catch {
    return NextResponse.json({ code: "itinerary_unavailable" }, { status: 500 });
  }
}
