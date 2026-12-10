import { notFound } from "next/navigation";
import { inventoryOperationsEnabled, isInventoryOperator } from "@/lib/inventory-operators";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { InventoryControls } from "./InventoryControls";

export default async function InventoryOperationsPage() {
  if (!inventoryOperationsEnabled()) notFound();
  const client = await createServerSupabaseClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (!user || error || !isInventoryOperator(user.id)) notFound();
  return <InventoryControls subject={user.id} />;
}
