import type { PrismaClient } from "@prisma/client";
import { lockInventory } from "./inventory-hold.ts";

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
