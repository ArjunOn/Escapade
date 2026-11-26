import { NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { db } from "@/lib/db";
import { parseAvailability, readAvailability, replaceAvailability } from "@/lib/owned-availability";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET() {
  try {
    const client = await createServerSupabaseClient();
    const { data: { user }, error } = await client.auth.getUser();
    if (error || !user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
    const actor = await resolveAppUser(db.user, user);
    return NextResponse.json({ availability: actor ? await readAvailability(db, actor.id) : null });
  } catch {
    return NextResponse.json({ code: "availability_unavailable" }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const client = await createServerSupabaseClient();
    const { data: { user }, error } = await client.auth.getUser();
    if (error || !user) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
    const availability = parseAvailability(await request.json().catch(() => null));
    if (!availability) return NextResponse.json({ code: "invalid_availability" }, { status: 400 });
    const actor = await resolveAppUser(db.user, user, true);
    if (!actor) return NextResponse.json({ code: "profile_unavailable" }, { status: 409 });
    await replaceAvailability(db, actor.id, availability);
    return NextResponse.json({ availability });
  } catch {
    return NextResponse.json({ code: "availability_unavailable" }, { status: 500 });
  }
}
