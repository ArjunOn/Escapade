import { privateJson } from "@/lib/private-response";
import { resolveAppUser } from "@/lib/app-identity";
import { readBoundedJson } from "@/lib/bounded-json";
import { db } from "@/lib/db";
import { applyItinerary, parseItineraryApproval } from "@/lib/itinerary-approval";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return privateJson({ code: "unauthorized" }, { status: 401 });
    const expectedSubject = request.headers.get("X-Escapade-Subject");
    if (expectedSubject !== null && expectedSubject !== user.id) {
      return privateJson({ code: "session_changed" }, { status: 403 });
    }
    const payload = await readBoundedJson(request.body, 16 * 1024);
    if (payload.outcome === "too_large") {
      return privateJson({ code: "request_too_large" }, { status: 413 });
    }
    const input = parseItineraryApproval(payload.outcome === "ready" ? payload.body : null);
    if (!input) return privateJson({ code: "invalid_itinerary" }, { status: 400 });
    const actor = await resolveAppUser(db.user, user);
    const result = actor ? await applyItinerary(db, actor.id, input, new Date()) : { outcome: "missing" } as const;
    if (result.outcome === "missing") return privateJson({ code: "budget_not_found" }, { status: 404 });
    if (result.outcome !== "saved") return privateJson({ code: "itinerary_" + result.outcome }, { status: 409 });
    return privateJson({ saved: true }, { status: result.created ? 201 : 200 });
  } catch {
    return privateJson({ code: "itinerary_unavailable" }, { status: 500 });
  }
}
