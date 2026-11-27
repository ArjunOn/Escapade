import { NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { db } from "@/lib/db";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const client = await createServerSupabaseClient();
    const { data: { user }, error } = await client.auth.getUser();
    if (error || !user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
    const expectedSubject = request.headers.get("X-Escapade-Subject");
    if (expectedSubject !== null && expectedSubject !== user.id) {
      return NextResponse.json({ code: "session_changed" }, { status: 403 });
    }
    const actor = await resolveAppUser(db.user, user);
    const { id } = await params;
    const result = actor ? await db.plannerMemory.deleteMany({ where: { id, userId: actor.id } }) : null;
    return result?.count ? new NextResponse(null, { status: 204 })
      : NextResponse.json({ code: "memory_not_found" }, { status: 404 });
  } catch {
    return NextResponse.json({ code: "memory_unavailable" }, { status: 500 });
  }
}
