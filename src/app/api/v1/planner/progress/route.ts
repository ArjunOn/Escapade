import { privateJson } from "@/lib/private-response";
import { resolveAppUser } from "@/lib/app-identity";
import { db } from "@/lib/db";
import { readCompletionSummary } from "@/lib/synced-progress";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET() {
  try {
    const client = await createServerSupabaseClient();
    const { data: { user }, error } = await client.auth.getUser();
    if (error || !user) return privateJson({ code: "unauthorized" }, { status: 401 });
    const actor = await resolveAppUser(db.user, user);
    const to = new Date();
    const from = new Date(to.getTime() - 30 * 86_400_000);
    return privateJson({ summary: actor ? await readCompletionSummary(db, actor.id, from, to)
      : { scheduled: 0, completed: 0 } });
  } catch {
    return privateJson({ code: "progress_unavailable" }, { status: 500 });
  }
}
