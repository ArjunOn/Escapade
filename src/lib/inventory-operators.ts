import { isAllowlistedOperator } from "./operator-subject.ts";

export function inventoryOperationsEnabled() {
  return process.env.ESCAPADE_INVENTORY_OPERATIONS_ENABLED === "true";
}

export function isInventoryOperator(subject: string) {
  return isAllowlistedOperator(subject, process.env.ESCAPADE_INVENTORY_OPERATOR_SUBJECTS);
}
