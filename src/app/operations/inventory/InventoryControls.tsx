"use client";

import { useState, type FormEvent } from "react";
import { LedgerAmount } from "@/components/features/budget/LedgerAmount";

type Inventory = { id: string; active: boolean; revision: number; capacity: number; currency: string | null; unitPriceMinor: string | null };
const endpoint = "/api/v1/operations/inventory";

export function InventoryControls({ subject }: { subject: string }) {
  const [code, setCode] = useState("");
  const [inventory, setInventory] = useState<Inventory | null>(null);
  const [operationId, setOperationId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const headers = { "X-Escapade-Subject": subject };

  async function readInventory(id: string) {
    const response = await fetch(endpoint + "?id=" + encodeURIComponent(id), { headers, cache: "no-store" });
    if (!response.ok) throw new Error();
    const data: { inventory: Inventory } = await response.json();
    setInventory(data.inventory);
  }

  async function lookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !code.trim()) return;
    setBusy(true); setInventory(null); setOperationId(null); setError(""); setMessage("");
    try { await readInventory(code.trim()); }
    catch { setError("Could not load this inventory record."); }
    finally { setBusy(false); }
  }

  async function change() {
    if (!inventory || !operationId || busy) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch(endpoint, {
        method: "PATCH", headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ inventoryId: inventory.id, operationId, expectedRevision: inventory.revision,
          active: !inventory.active, confirmed: true }),
      });
      if (!response.ok && response.status !== 409) throw new Error();
      await readInventory(inventory.id);
      setOperationId(null);
      if (response.status === 409) setError("The change was rejected. Check the current status before trying again.");
      else setMessage(inventory.active ? "Inventory paused." : "Inventory reopened.");
    } catch {
      setError("Could not verify the change. Retry this confirmation or look up the inventory again.");
    } finally { setBusy(false); }
  }

  return <section className="mx-auto max-w-2xl space-y-4 px-4 py-6" aria-labelledby="inventory-operations-heading">
    <h1 id="inventory-operations-heading" className="text-2xl font-semibold">Inventory operations</h1>
    <form onSubmit={lookup} className="flex flex-wrap items-end gap-2">
      <label className="text-sm">Inventory code
        <input className="block rounded border px-2 py-1" required maxLength={100} disabled={busy} value={code}
          onChange={event => setCode(event.target.value)} />
      </label>
      <button type="submit" className="btn-secondary" disabled={busy}>Look up inventory</button>
    </form>
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
    {inventory && <div className="card space-y-3 p-4">
      <h2 className="font-semibold">{inventory.id}</h2>
      <p>{inventory.active ? "Active inventory" : "Paused inventory"} · {inventory.capacity} places</p>
      {inventory.currency && inventory.unitPriceMinor !== null
        ? <p>Quote per place <LedgerAmount currency={inventory.currency} amountMinor={inventory.unitPriceMinor} /></p>
        : <p>Quote unavailable</p>}
      {operationId ? <>
        <p>{inventory.active ? "Pause new holds and confirmations for this inventory?" : "Reopen this inventory for eligible customers?"}</p>
        <button type="button" className="btn-primary" disabled={busy} onClick={() => void change()}>
          {inventory.active ? "Confirm inventory pause" : "Confirm inventory reopening"}
        </button>
        <button type="button" className="btn-secondary ml-2" disabled={busy} onClick={() => setOperationId(null)}>Keep inventory status</button>
      </> : <button type="button" className="btn-secondary" disabled={busy || (!inventory.active && inventory.unitPriceMinor === null)}
        onClick={() => setOperationId(crypto.randomUUID())}>
        {inventory.active ? "Pause inventory" : "Reopen inventory"}
      </button>}
    </div>}
  </section>;
}
