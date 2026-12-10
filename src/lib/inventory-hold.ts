import type { Prisma, PrismaClient } from "@prisma/client";

const holdLifetimeMs = 10 * 60_000;
const quoteFields = { quoteCurrency: true, quoteTotalMinor: true } as const;
const holdFields = { id: true, quantity: true, expiresAt: true, releasedAt: true, ...quoteFields } as const;
const reservationFields = { id: true, quantity: true, confirmedAt: true, cancelledAt: true, ...quoteFields } as const;

function serializeQuote<T extends { quoteTotalMinor: bigint | null }>(row: T) {
  return { ...row, quoteTotalMinor: row.quoteTotalMinor?.toString() ?? null };
}

function ownedHold(inventoryId: string, actorId: string, holdId: string) {
  return { id: holdId, inventoryId, userId: actorId, user: { authUserId: { not: null } } };
}

export async function lockInventory(tx: Prisma.TransactionClient, inventoryId: string) {
  const [inventory] = await tx.$queryRaw<{ capacity: number; active: boolean; revision: number; currency: string | null; unitPriceMinor: bigint | null }[]>`
    SELECT capacity, active, revision, currency, "unitPriceMinor" FROM "MarketplaceInventory" WHERE id = ${inventoryId} FOR UPDATE
  `;
  return inventory;
}

async function canReserveInventory(tx: Prisma.TransactionClient, actorId: string) {
  const [allowed] = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM "User"
    WHERE id = ${actorId} AND "authUserId" IS NOT NULL AND "marketplaceReservationAllowed" AND "adultEligibilityVerified"
    FOR SHARE
  `;
  return Boolean(allowed);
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
    if (!inventory || !await canReserveInventory(tx, actorId)) return { outcome: "unavailable" } as const;
    const now = asOf ?? new Date();
    const key = { inventoryId, userId: actorId, operationId: operationId.toLowerCase() };
    const existing = await tx.inventoryHold.findUnique({
      where: { inventoryId_userId_operationId: key }, select: { ...holdFields, confirmedAt: true },
    });
    if (existing) {
      if (existing.quantity !== quantity) return { outcome: "conflict" } as const;
      const { confirmedAt, ...hold } = existing;
      if (confirmedAt || hold.releasedAt || hold.expiresAt <= now || hold.quoteTotalMinor === null) return { outcome: "closed" } as const;
      if (!inventory.active) return { outcome: "inventory_paused" } as const;
      return { outcome: "held", created: false, hold: serializeQuote(hold) } as const;
    }
    if (!inventory.active || inventory.currency === null || inventory.unitPriceMinor === null) {
      return { outcome: "unavailable" } as const;
    }
    const quoteTotalMinor = inventory.unitPriceMinor * BigInt(quantity);
    if (quoteTotalMinor > BigInt("9223372036854775807")) return { outcome: "unavailable" } as const;
    const reserved = await tx.inventoryHold.aggregate({
      where: { inventoryId, releasedAt: null, cancelledAt: null, OR: [
        { confirmedAt: { not: null } }, { expiresAt: { gt: now } },
      ] }, _sum: { quantity: true },
    });
    if ((reserved._sum.quantity ?? 0) + quantity > inventory.capacity) return { outcome: "capacity" } as const;
    const hold = await tx.inventoryHold.create({
      data: { ...key, quantity, expiresAt: new Date(now.getTime() + holdLifetimeMs),
        quoteCurrency: inventory.currency, quoteTotalMinor }, select: holdFields,
    });
    return { outcome: "held", created: true, hold: serializeQuote(hold) } as const;
  }, { isolationLevel: "ReadCommitted" });
}

export async function releaseInventoryHold(
  db: Pick<PrismaClient, "$transaction">, inventoryId: string, actorId: string, holdId: string, asOf?: Date,
) {
  return db.$transaction(async tx => {
    if (!await lockInventory(tx, inventoryId)) return false;
    const hold = await tx.inventoryHold.findFirst({
      where: ownedHold(inventoryId, actorId, holdId), select: { ...holdFields, confirmedAt: true },
    });
    if (!hold || hold.confirmedAt) return false;
    if (!hold.releasedAt) await tx.inventoryHold.update({
      where: { id: hold.id }, data: { releasedAt: asOf ?? new Date() },
    });
    return true;
  });
}

export async function confirmInventoryReservation(
  db: Pick<PrismaClient, "$transaction">, inventoryId: string, actorId: string, holdId: string,
  acceptedQuote: { currency: string; totalMinor: string }, asOf?: Date,
) {
  return db.$transaction(async tx => {
    const inventory = await lockInventory(tx, inventoryId);
    if (!inventory || !await canReserveInventory(tx, actorId)) return { outcome: "unavailable" } as const;
    const hold = await tx.inventoryHold.findFirst({
      where: ownedHold(inventoryId, actorId, holdId), select: { ...reservationFields, expiresAt: true, releasedAt: true },
    });
    if (!hold) return { outcome: "unavailable" } as const;
    const { expiresAt, releasedAt, ...reservation } = hold;
    const now = asOf ?? new Date();
    if (releasedAt || reservation.cancelledAt) return { outcome: "closed" } as const;
    if (reservation.quoteCurrency === null || reservation.quoteTotalMinor === null ||
        reservation.quoteCurrency !== acceptedQuote.currency || reservation.quoteTotalMinor.toString() !== acceptedQuote.totalMinor) {
      return { outcome: "quote_mismatch" } as const;
    }
    if (reservation.confirmedAt) return { outcome: "confirmed", created: false, reservation: serializeQuote(reservation) } as const;
    if (expiresAt <= now) return { outcome: "closed" } as const;
    if (!inventory.active) return { outcome: "inventory_paused" } as const;
    const confirmed = await tx.inventoryHold.update({
      where: { id: holdId }, data: { confirmedAt: now }, select: reservationFields,
    });
    return { outcome: "confirmed", created: true, reservation: serializeQuote(confirmed) } as const;
  });
}

export async function cancelInventoryReservation(
  db: Pick<PrismaClient, "$transaction">, inventoryId: string, actorId: string, holdId: string, asOf?: Date,
) {
  return db.$transaction(async tx => {
    if (!await lockInventory(tx, inventoryId)) return false;
    const hold = await tx.inventoryHold.findFirst({
      where: ownedHold(inventoryId, actorId, holdId), select: reservationFields,
    });
    if (!hold?.confirmedAt) return false;
    if (!hold.cancelledAt) await tx.inventoryHold.update({
      where: { id: holdId }, data: { cancelledAt: asOf ?? new Date() },
    });
    return true;
  });
}

export async function listOwnedReservations(
  db: Pick<PrismaClient, "inventoryHold">, actorId: string, after?: string, asOf = new Date(),
) {
  const limit = 50;
  const rows = await db.inventoryHold.findMany({
    where: { userId: actorId, user: { authUserId: { not: null } }, ...(after && { id: { gt: after } }) },
    select: { ...holdFields, ...reservationFields, inventoryId: true, inventory: { select: { active: true } } },
    orderBy: { id: "asc" },
    take: limit + 1,
  });
  const reservations = rows.slice(0, limit).map(({ inventory, ...row }) => ({
    ...serializeQuote(row),
    status: row.cancelledAt ? "cancelled" : row.confirmedAt ? "confirmed" :
      row.releasedAt ? "released" : row.expiresAt <= asOf ? "expired" : inventory.active ? "held" : "paused",
  }));
  return { reservations, nextCursor: rows.length > limit ? rows[limit - 1].id : null };
}
