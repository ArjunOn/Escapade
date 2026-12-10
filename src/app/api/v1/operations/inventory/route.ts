import { NextRequest, NextResponse } from "next/server";
import { readBoundedJson } from "@/lib/bounded-json";
import { db } from "@/lib/db";
import { changeInventoryState } from "@/lib/inventory-operations";
import { isAllowlistedOperator, operatorSubjectPattern } from "@/lib/operator-subject";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const headers = { "Cache-Control": "private, no-store" };
const idPattern = /^[A-Za-z0-9_-]{1,100}$/;

async function handle(request: NextRequest) {
  const error = (code: string, status: number) => NextResponse.json({ code }, { status, headers });
  if (process.env.ESCAPADE_INVENTORY_OPERATIONS_ENABLED !== "true") return error("not_found", 404);
  try {
    const client = await createServerSupabaseClient();
    const { data: { user }, error: authError } = await client.auth.getUser();
    if (!user || authError) return error("unauthorized", 401);
    if (request.headers.get("X-Escapade-Subject") !== user.id) return error("session_changed", 403);
    if (!isAllowlistedOperator(user.id, process.env.ESCAPADE_INVENTORY_OPERATOR_SUBJECTS)) return error("not_found", 404);

    if (request.method === "GET") {
      const id = request.nextUrl.searchParams.get("id");
      if (!id || !idPattern.test(id)) return error("invalid_inventory_id", 400);
      const inventory = await db.marketplaceInventory.findUnique({
        where: { id }, select: { id: true, active: true, revision: true, capacity: true, currency: true, unitPriceMinor: true },
      });
      if (!inventory) return error("inventory_not_found", 404);
      return NextResponse.json({ inventory: { ...inventory, unitPriceMinor: inventory.unitPriceMinor?.toString() ?? null } }, { headers });
    }

    const payload = await readBoundedJson(request.body, 4096);
    if (payload.outcome === "too_large") return error("request_too_large", 413);
    if (payload.outcome !== "ready" || !payload.body || typeof payload.body !== "object") return error("invalid_inventory_change", 400);
    const { inventoryId, operationId, active, expectedRevision, confirmed } = payload.body;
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

export { handle as GET, handle as PATCH };
