import type { Prisma, PrismaClient } from "@prisma/client";
import { parsePlannerPreferences } from "./planner-preferences.ts";

const memoryLifetime = 30 * 86_400_000;

export function parseMemoryInterest(interest: unknown) {
  return parsePlannerPreferences({ interests: [interest], vibes: [] })?.interests[0] ?? null;
}

export async function readPlannerMemory(db: Pick<PrismaClient, "user">, userId: string, now: Date) {
  const owner = await db.user.findUnique({
    where: { id: userId, plannerMemoryAllowed: true },
    select: {
      plannerMemories: {
        where: { expiresAt: { gt: now } },
        select: { id: true, interest: true, expiresAt: true },
        orderBy: { id: "asc" },
      },
    },
  });
  return { allowed: owner !== null, items: owner?.plannerMemories ?? [] };
}

async function lockMemoryConsent(db: Prisma.TransactionClient, userId: string) {
  const [owner] = await db.$queryRaw<{ plannerMemoryAllowed: boolean }[]>`
    SELECT "plannerMemoryAllowed" FROM "User" WHERE id = ${userId} FOR NO KEY UPDATE
  `;
  return owner?.plannerMemoryAllowed === true;
}

export async function setPlannerMemoryConsent(db: Pick<PrismaClient, "$transaction">, userId: string, allowed: boolean) {
  await db.$transaction(async tx => {
    await lockMemoryConsent(tx, userId);
    await tx.user.update({ where: { id: userId }, data: { plannerMemoryAllowed: allowed } });
    if (!allowed) await tx.plannerMemory.deleteMany({ where: { userId } });
  });
}

export async function rememberPlannerInterest(db: Pick<PrismaClient, "$transaction">, userId: string, interest: string, now: Date) {
  return db.$transaction(async tx => {
    if (!await lockMemoryConsent(tx, userId)) return { outcome: "disabled" } as const;
    await tx.plannerMemory.deleteMany({ where: { userId, expiresAt: { lte: now } } });
    const existing = await tx.plannerMemory.findUnique({ where: { userId_interest: { userId, interest } } });
    if (existing) return { outcome: "existing", item: existing } as const;
    if (await tx.plannerMemory.count({ where: { userId } }) >= 24) return { outcome: "limit" } as const;
    const item = await tx.plannerMemory.create({
      data: { userId, interest, expiresAt: new Date(now.getTime() + memoryLifetime) },
    });
    return { outcome: "created", item } as const;
  });
}
