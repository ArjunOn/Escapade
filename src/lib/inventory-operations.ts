import { createHash } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { ledgerCurrencies } from "./budget-display.ts";
import { lockInventory } from "./inventory-hold.ts";

export const inventoryFields = { id: true, active: true, revision: true, capacity: true, currency: true, unitPriceMinor: true } as const;

export function parseInventoryProvision(input: Record<string, unknown>) {
  const { capacity, currency, unitPriceMinor } = input;
  if (typeof capacity !== "number" || !Number.isInteger(capacity) || capacity < 1 || capacity > 2147483647 ||
      typeof currency !== "string" || !ledgerCurrencies.includes(currency) ||
      typeof unitPriceMinor !== "string" || !/^(?:0|[1-9]\d{0,18})$/.test(unitPriceMinor)) return null;
  const price = BigInt(unitPriceMinor);
  return price <= BigInt("9223372036854775807") ? { capacity, currency, unitPriceMinor: price } : null;
}

export function provisionInventory(
  db: Pick<PrismaClient, "$transaction">, operatorSubject: string, operationId: string,
  input: NonNullable<ReturnType<typeof parseInventoryProvision>>,
) {
  const id = createHash("sha256").update(JSON.stringify([operatorSubject, operationId])).digest("hex");
  return db.$transaction(async tx => {
    const { count } = await tx.marketplaceInventory.createMany({
      data: { id, ...input, createdBySubject: operatorSubject }, skipDuplicates: true,
    });
    const { createdBySubject, ...inventory } = await tx.marketplaceInventory.findUniqueOrThrow({
      where: { id }, select: { ...inventoryFields, createdBySubject: true },
    });
    if (createdBySubject !== operatorSubject || inventory.capacity !== input.capacity ||
        inventory.currency !== input.currency || inventory.unitPriceMinor !== input.unitPriceMinor) return null;
    return { inventory, created: count === 1 };
  });
}

export function changeInventoryState(db: Pick<PrismaClient, "$transaction">, input: {
  inventoryId: string; operationId: string; operatorSubject: string; active: boolean; expectedRevision: number;
}) {
  return db.$transaction(async tx => {
    const { inventoryId, operationId, operatorSubject, active, expectedRevision } = input;
    const inventory = await lockInventory(tx, inventoryId);
    if (!inventory) return "missing";
    const previous = await tx.marketplaceInventoryStateChange.findUnique({
      where: { inventoryId_operationId: { inventoryId, operationId } },
    });
    if (previous) return previous.operatorSubject === operatorSubject && previous.active === active &&
      previous.expectedRevision === expectedRevision ? "saved" : "stale";
    if (inventory.revision !== expectedRevision || inventory.active === active) return "stale";
    if (active && (inventory.currency === null || inventory.unitPriceMinor === null)) return "unavailable";
    await tx.marketplaceInventory.update({ where: { id: inventoryId }, data: { active, revision: { increment: 1 } } });
    await tx.marketplaceInventoryStateChange.create({ data: input });
    return "saved";
  });
}
