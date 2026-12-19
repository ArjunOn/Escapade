import { NextResponse } from "next/server";
import { resolveAppUser } from "@/lib/app-identity";
import { db } from "@/lib/db";
import { readBoundedJson } from "@/lib/bounded-json";
import { listPlannerSyncDevices, registerPlannerSyncDevice, revokePlannerSyncDevice } from "@/lib/planner-sync-device";
import { currentPlannerDevice, plannerSyncCookieName, plannerSyncDeviceRequired } from "@/lib/planner-sync-request";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };

async function handle(request: Request) {
  try {
    const auth = await createServerSupabaseClient();
    const { data: { user }, error } = await auth.auth.getUser();
    if (error || !user) return NextResponse.json({ code: "unauthorized" }, { status: 401, headers });
    if (request.headers.get("X-Escapade-Subject") !== user.id) {
      return NextResponse.json({ code: "session_changed" }, { status: 403, headers });
    }
    const required = plannerSyncDeviceRequired();
    if (!required) return NextResponse.json({ required, currentDeviceId: null, devices: [] }, { headers });
    const actor = await resolveAppUser(db.user, user, request.method === "POST");
    if (!actor) return request.method === "GET"
      ? NextResponse.json({ required, currentDeviceId: null, devices: [] }, { headers })
      : NextResponse.json({ code: "profile_unavailable" }, { status: 409, headers });
    const currentDeviceId = await currentPlannerDevice(user.id, actor.id);
    if (request.method === "GET") {
      return NextResponse.json({ required, currentDeviceId, devices: await listPlannerSyncDevices(db, actor.id) }, { headers });
    }
    const payload = await readBoundedJson(request.body, 4096);
    if (payload.outcome === "too_large") return NextResponse.json({ code: "request_too_large" }, { status: 413, headers });
    const body = payload.outcome === "ready" ? payload.body : null;
    if (request.method === "DELETE") {
      if (typeof body?.id !== "string" || !/^[a-zA-Z0-9_-]{1,120}$/.test(body.id)) {
        return NextResponse.json({ code: "invalid_device" }, { status: 400, headers });
      }
      if (!await revokePlannerSyncDevice(db, actor.id, body.id)) {
        return NextResponse.json({ code: "device_unavailable" }, { status: 404, headers });
      }
      return new NextResponse(null, { status: 204, headers });
    }
    if (currentDeviceId) return NextResponse.json({ currentDeviceId }, { headers });
    const registered = await registerPlannerSyncDevice(db, actor.id, "This browser");
    if (!registered) return NextResponse.json({ code: "device_limit" }, { status: 409, headers });
    const response = NextResponse.json({ currentDeviceId: registered.device.id }, { status: 201, headers });
    response.cookies.set(plannerSyncCookieName(user.id), registered.device.id + "." + registered.secret, {
      httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict",
      path: "/api/v1/planner", expires: registered.device.expiresAt,
    });
    return response;
  } catch {
    return NextResponse.json({ code: "device_unavailable" }, { status: 500, headers });
  }
}

export { handle as GET, handle as POST, handle as DELETE };
