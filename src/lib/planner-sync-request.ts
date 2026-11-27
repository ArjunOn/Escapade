import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { authorizePlannerSyncDevice } from "@/lib/planner-sync-device";

export function plannerSyncDeviceRequired() {
  return process.env.ESCAPADE_REQUIRE_SYNC_DEVICE === "true";
}

export function plannerSyncCookieName(subject: string) {
  return "escapade-sync-" + createHash("sha256").update(subject).digest("hex").slice(0, 32);
}

export async function currentPlannerDevice(subject: string, actorId: string) {
  const cookie = (await cookies()).get(plannerSyncCookieName(subject))?.value;
  const [id, secret, extra] = cookie?.split(".") ?? [];
  if (!id || !secret || extra !== undefined) return null;
  return await authorizePlannerSyncDevice(db, actorId, id, secret) ? id : null;
}

export async function permitsPlannerReplay(request: Request, subject: string, actorId?: string) {
  if (request.headers.get("X-Escapade-Planner-Replay") !== "1" || !plannerSyncDeviceRequired()) return true;
  return Boolean(actorId && await currentPlannerDevice(subject, actorId));
}
