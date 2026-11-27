import type { Prisma, PrismaClient } from "@prisma/client";

const holdLifetimeMs = 10 * 60_000;
const holdFields = { id: true, quantity: true, expiresAt: true, releasedAt: true } as const;

async function lockInventory(tx: Prisma.TransactionClient, inventoryId: string) {
  const [inventory] = await tx.$queryRaw<{ capacity: number; active: boolean }[]>`
    SELECT capacity, active FROM "MarketplaceInventory" WHERE id = ${inventoryId} FOR UPDATE
  `;
  return inventory;
}

export async function createInventoryHold(
  db: Pick<PrismaClient, "$transaction">, inventoryId: string, actorId: string,
  request: { operationId: string; quantity: number }, asOf?: Date,
) {
  const { operationId, quantity } = request;
  if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(operationId) ||
      !Number.isInteger(quantity) || quantity < 1 || quantity > 100) return { outcome: "invalid" } as const;

  return db.$transaction(async tx => {
    const inventory = await lockInventory(tx, inventoryId);
    if (!inventory) return { outcome: "unavailable" } as const;
    const user = await tx.user.findFirst({ where: { id: actorId, authUserId: { not: null } }, select: { id: true } });
    if (!user) return { outcome: "unavailable" } as const;
    const now = asOf ?? new Date();
    const key = { inventoryId, userId: actorId, operationId: operationId.toLowerCase() };
    const existing = await tx.inventoryHold.findUnique({
      where: { inventoryId_userId_operationId: key }, select: holdFields,
    });
    if (existing) {
      if (existing.quantity !== quantity) return { outcome: "conflict" } as const;
      if (existing.releasedAt || existing.expiresAt <= now) return { outcome: "closed" } as const;
      return { outcome: "held", created: false, hold: existing } as const;
    }
    if (!inventory.active) return { outcome: "unavailable" } as const;
    const reserved = await tx.inventoryHold.aggregate({
      where: { inventoryId, releasedAt: null, expiresAt: { gt: now } }, _sum: { quantity: true },
    });
    if ((reserved._sum.quantity ?? 0) + quantity > inventory.capacity) return { outcome: "capacity" } as const;
    const hold = await tx.inventoryHold.create({
      data: { ...key, quantity, expiresAt: new Date(now.getTime() + holdLifetimeMs) }, select: holdFields,
    });
    return { outcome: "held", created: true, hold } as const;
  }, { isolationLevel: "ReadCommitted" });
}

export async function releaseInventoryHold(
  db: Pick<PrismaClient, "$transaction">, inventoryId: string, actorId: string, holdId: string, asOf?: Date,
) {
  return db.$transaction(async tx => {
    if (!await lockInventory(tx, inventoryId)) return false;
    const hold = await tx.inventoryHold.findFirst({
      where: { id: holdId, inventoryId, userId: actorId, user: { authUserId: { not: null } } }, select: holdFields,
    });
    if (!hold) return false;
    if (!hold.releasedAt) await tx.inventoryHold.update({
      where: { id: hold.id }, data: { releasedAt: asOf ?? new Date() },
    });
    return true;
  });
}
