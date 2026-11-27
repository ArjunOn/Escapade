import { NextResponse } from "next/server";
import { readAccountExport } from "@/lib/account-export";
import { resolveAppUser } from "@/lib/app-identity";
import { db } from "@/lib/db";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return NextResponse.json({ code: "unauthorized" }, { status: 401, headers });
    if (request.headers.get("X-Escapade-Subject") !== user.id) {
      return NextResponse.json({ code: "session_changed" }, { status: 403, headers });
    }
    const owner = await resolveAppUser(db.user, user);
    const result = owner ? await readAccountExport(db, owner.id) : null;
    if (!result || result.outcome === "missing") {
      return NextResponse.json({ code: "profile_unavailable" }, { status: 404, headers });
    }
    if (result.outcome === "too_large") {
      return NextResponse.json({ code: "export_too_large" }, { status: 422, headers });
    }
    return NextResponse.json(result.archive, { headers: {
      ...headers,
      "Content-Disposition": 'attachment; filename="escapade-account.json"',
      "X-Content-Type-Options": "nosniff",
    } });
  } catch {
    return NextResponse.json({ code: "export_unavailable" }, { status: 500, headers });
  }
}
