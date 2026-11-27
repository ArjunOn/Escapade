import { createHash, randomBytes } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";

const deviceLifetime = 30 * 86_400_000;
const deviceFields = { id: true, label: true, createdAt: true, expiresAt: true, revokedAt: true } as const;
export type PlannerReplayCredential = { id: string; secret: string } | null | undefined;

function hashCredential(credential: string) {
  return createHash("sha256").update(credential).digest("hex");
}

export async function runPlannerMutation<T>(
  db: Pick<PrismaClient, "$transaction">, userId: string, credential: PlannerReplayCredential,
  mutate: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  if (credential === null) return { authorized: false } as const;
  return db.$transaction(async tx => {
    if (credential) {
      if (!/^[a-zA-Z0-9_-]{43}$/.test(credential.secret)) return { authorized: false } as const;
      const [device] = await tx.$queryRaw<{ expiresAt: Date }[]>`
        SELECT d."expiresAt" FROM "PlannerSyncDevice" d JOIN "User" u ON u.id = d."userId"
        WHERE d.id = ${credential.id} AND d."userId" = ${userId}
          AND d."tokenHash" = ${hashCredential(credential.secret)} AND d."revokedAt" IS NULL
          AND u."authUserId" IS NOT NULL
        FOR SHARE OF d
      `;
      if (!device || device.expiresAt <= new Date()) return { authorized: false } as const;
    }
    return { authorized: true, value: await mutate(tx) } as const;
  }, { isolationLevel: "ReadCommitted" });
}

export async function registerPlannerSyncDevice(
  db: Pick<PrismaClient, "$transaction">, userId: string, label: string, asOf?: Date,
) {
  if (!label.trim() || label.length > 80 || /[\u0000-\u001f\u007f]/.test(label)) return null;
  return db.$transaction(async tx => {
    const [user] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "User" WHERE id = ${userId} AND "authUserId" IS NOT NULL FOR NO KEY UPDATE
    `;
    if (!user) return null;
    const now = asOf ?? new Date();
    if (await tx.plannerSyncDevice.count({ where: { userId, revokedAt: null, expiresAt: { gt: now } } }) >= 10) return null;
    const secret = randomBytes(32).toString("base64url");
    const device = await tx.plannerSyncDevice.create({
      data: { userId, label: label.trim(), tokenHash: hashCredential(secret), createdAt: now,
        expiresAt: new Date(now.getTime() + deviceLifetime) }, select: deviceFields,
    });
    return { device, secret };
  });
}

export function listPlannerSyncDevices(db: Pick<PrismaClient, "plannerSyncDevice">, userId: string, now = new Date()) {
  return db.plannerSyncDevice.findMany({
    where: { userId, revokedAt: null, expiresAt: { gt: now } }, select: deviceFields, orderBy: { createdAt: "desc" },
  });
}

export async function authorizePlannerSyncDevice(
  db: Pick<PrismaClient, "plannerSyncDevice">, userId: string, deviceId: string, secret: string, now = new Date(),
) {
  if (!/^[a-zA-Z0-9_-]{43}$/.test(secret)) return false;
  return await db.plannerSyncDevice.findFirst({
    where: { id: deviceId, userId, tokenHash: hashCredential(secret), revokedAt: null, expiresAt: { gt: now },
      user: { authUserId: { not: null } } },
    select: { id: true },
  }) !== null;
}

export async function revokePlannerSyncDevice(
  db: Pick<PrismaClient, "plannerSyncDevice">, userId: string, deviceId: string, now = new Date(),
) {
  const result = await db.plannerSyncDevice.updateMany({
    where: { id: deviceId, userId, revokedAt: null }, data: { revokedAt: now },
  });
  return result.count === 1;
}
