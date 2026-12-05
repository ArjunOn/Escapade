import { NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { readBoundedJson } from "@/lib/bounded-json";
import { db } from "@/lib/db";
import { isGroupReportCategory } from "@/lib/group-report-categories";
import { hasPlanningGroupPermission, lockPlanningGroup } from "@/lib/planning-group";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };

export async function POST(request: Request) {
  const error = (code: string, status: number) => NextResponse.json({ code }, { status, headers });
  if (process.env.ESCAPADE_PRIVATE_GROUPS_ENABLED !== "true" || process.env.ESCAPADE_GROUP_REPORTS_ENABLED !== "true") {
    return error("not_found", 404);
  }
  try {
    const client = await createServerSupabaseClient();
    const { data: { user }, error: authError } = await client.auth.getUser();
    if (!user || authError) return error("unauthorized", 401);
    if (request.headers.get("X-Escapade-Subject") !== user.id) return error("session_changed", 403);
    const payload = await readBoundedJson(request.body, 4096);
    if (payload.outcome === "too_large") return error("request_too_large", 413);
    if (payload.outcome !== "ready" || typeof payload.body?.groupId !== "string" ||
        !/^[A-Za-z0-9_-]{1,100}$/.test(payload.body.groupId) || !isGroupReportCategory(payload.body.category)) {
      return error("invalid_report", 400);
    }
    const { groupId, category } = payload.body;
    const actor = await resolveAppUser(db.user, user);
    if (!actor) return error("group_unavailable", 404);
    const accepted = await db.$transaction(async tx => {
      if (!(await lockPlanningGroup(tx, groupId)).length ||
          !await hasPlanningGroupPermission(tx, groupId, actor.id, "report")) return false;
      await tx.planningGroupReport.createMany({ data: { groupId, userId: actor.id, category }, skipDuplicates: true });
      return true;
    });
    return accepted ? new NextResponse(null, { status: 204, headers }) : error("group_unavailable", 404);
  } catch {
    return error("report_unavailable", 500);
  }
}
