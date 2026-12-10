import { NextRequest, NextResponse } from "next/server";
import { readBoundedJson } from "@/lib/bounded-json";
import { db } from "@/lib/db";
import { changeInventoryState, inventoryFields, parseInventoryProvision, provisionInventory } from "@/lib/inventory-operations";
import { inventoryOperationsEnabled, isInventoryOperator } from "@/lib/inventory-operators";
import { operatorSubjectPattern } from "@/lib/operator-subject";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };
const idPattern = /^[A-Za-z0-9_-]{1,100}$/;

function serializeInventory<T extends { unitPriceMinor: bigint | null }>(inventory: T, status = 200) {
  return NextResponse.json({ inventory: { ...inventory, unitPriceMinor: inventory.unitPriceMinor?.toString() ?? null } }, { status, headers });
}

async function handle(request: NextRequest) {
  const error = (code: string, status: number) => NextResponse.json({ code }, { status, headers });
  if (!inventoryOperationsEnabled()) return error("not_found", 404);
  try {
    const client = await createServerSupabaseClient();
    const { data: { user }, error: authError } = await client.auth.getUser();
    if (!user || authError) return error("unauthorized", 401);
    if (request.headers.get("X-Escapade-Subject") !== user.id) return error("session_changed", 403);
    if (!isInventoryOperator(user.id)) return error("not_found", 404);

    if (request.method === "GET") {
      const id = request.nextUrl.searchParams.get("id");
      if (!id || !idPattern.test(id)) return error("invalid_inventory_id", 400);
      const inventory = await db.marketplaceInventory.findUnique({
        where: { id }, select: inventoryFields,
      });
      if (!inventory) return error("inventory_not_found", 404);
      return serializeInventory(inventory);
    }

    const payload = await readBoundedJson(request.body, 4096);
    if (payload.outcome === "too_large") return error("request_too_large", 413);
    if (payload.outcome !== "ready" || !payload.body || typeof payload.body !== "object") return error("invalid_inventory_change", 400);
    const { inventoryId, operationId, active, expectedRevision, confirmed } = payload.body;
    if (request.method === "POST") {
      const input = parseInventoryProvision(payload.body);
      if (!input || active !== undefined || confirmed !== true ||
          typeof operationId !== "string" || !operatorSubjectPattern.test(operationId)) return error("invalid_inventory_provision", 400);
      const result = await provisionInventory(db, user.id.toLowerCase(), operationId.toLowerCase(), input);
      return result ? serializeInventory(result.inventory, result.created ? 201 : 200) : error("inventory_key_conflict", 409);
    }
    if (typeof inventoryId !== "string" || !idPattern.test(inventoryId) ||
        typeof operationId !== "string" || !operatorSubjectPattern.test(operationId) || typeof active !== "boolean" ||
        !Number.isInteger(expectedRevision) || expectedRevision < 0 || expectedRevision >= 2147483647 || confirmed !== true) {
      return error("invalid_inventory_change", 400);
    }
    const outcome = await changeInventoryState(db, {
      inventoryId, operationId: operationId.toLowerCase(), operatorSubject: user.id.toLowerCase(), active, expectedRevision,
    });
    if (outcome === "missing") return error("inventory_not_found", 404);
    if (outcome !== "saved") return error(outcome === "stale" ? "inventory_state_changed" : "inventory_quote_unavailable", 409);
    return new NextResponse(null, { status: 204, headers });
  } catch {
    return error("inventory_unavailable", 500);
  }
}

export { handle as GET, handle as PATCH, handle as POST };
