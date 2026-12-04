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

async function readPlannerDeviceCookie(subject: string) {
  const cookie = (await cookies()).get(plannerSyncCookieName(subject))?.value;
  const [id, secret, extra] = cookie?.split(".") ?? [];
  if (!id || !secret || extra !== undefined) return null;
  return { id, secret };
}

export async function currentPlannerDevice(subject: string, actorId: string) {
  const credential = await readPlannerDeviceCookie(subject);
  if (!credential) return null;
  return await authorizePlannerSyncDevice(db, actorId, credential.id, credential.secret) ? credential.id : null;
}

export async function plannerReplayCredential(request: Request, subject: string) {
  if (request.headers.get("X-Escapade-Planner-Replay") !== "1" || !plannerSyncDeviceRequired()) return undefined;
  return readPlannerDeviceCookie(subject);
}

export function plannerActionRevision(request: Request) {
  const revision = request.headers.get("X-Escapade-Slot-Revision");
  if (revision === null) return request.headers.get("X-Escapade-Planner-Replay") === "1" ? null : undefined;
  return /^\d+$/.test(revision) && Number(revision) <= 2147483647 ? Number(revision) : null;
}
