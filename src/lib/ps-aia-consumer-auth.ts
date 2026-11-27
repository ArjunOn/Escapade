import { createHash, timingSafeEqual } from "node:crypto";
import { configuredAvailabilityConsumers } from "./ps-aia-availability.ts";

export function authenticateAvailabilityConsumer(headers: Headers, env: Record<string, string | undefined>) {
  if (env.ESCAPADE_AVAILABILITY_TRANSPORT_ENABLED !== "true") return null;
  const consumer = headers.get("X-Escapade-Consumer");
  const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(headers.get("Authorization") ?? "")?.[1];
  if (!consumer || !token || !configuredAvailabilityConsumers(env.ESCAPADE_AVAILABILITY_CONSUMERS).includes(consumer)) return null;
  try {
    const hashes: unknown = JSON.parse(env.ESCAPADE_AVAILABILITY_CONSUMER_HASHES ?? "{}");
    if (!hashes || typeof hashes !== "object" || Array.isArray(hashes) || !Object.hasOwn(hashes, consumer)) return null;
    const expected = (hashes as Record<string, unknown>)[consumer];
    if (typeof expected !== "string" || !/^[0-9a-f]{64}$/.test(expected) ||
        Object.values(hashes).filter(hash => hash === expected).length !== 1) return null;
    const provided = createHash("sha256").update(token).digest();
    return timingSafeEqual(provided, Buffer.from(expected, "hex")) ? consumer : null;
  } catch {
    return null;
  }
}
