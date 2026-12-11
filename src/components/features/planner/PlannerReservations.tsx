"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { LedgerAmount } from "@/components/features/budget/LedgerAmount";
import { useBrowserLocales } from "@/lib/browser-locales";

type Reservation = {
  id: string; inventoryId: string; quantity: number; expiresAt: string;
  quoteCurrency: string | null; quoteTotalMinor: string | null;
  status: "held" | "paused" | "confirmed" | "cancelled" | "released" | "expired";
};
type Page = { reservations: Reservation[]; nextCursor: string | null; canHold: boolean };
type Action = "confirm" | "release" | "cancel";
const endpoint = "/api/v1/reservations";
const actionLabel = { confirm: "Confirm reservation", release: "Release hold", cancel: "Cancel reservation" };

async function readReservations(subject: string, after?: string, signal?: AbortSignal): Promise<Page | null> {
  const response = await fetch(endpoint + (after ? "?after=" + encodeURIComponent(after) : ""), {
    signal, cache: "no-store", headers: { "X-Escapade-Subject": subject },
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error();
  return response.json();
}

export function PlannerReservations({ subject }: { subject: string }) {
  const browserLocales = useBrowserLocales();
  const locales = browserLocales ? browserLocales.split(",") : ["en-US"];
  const [page, setPage] = useState<Page | null>(null);
  const draft = useRef<{ key: string; operationId: string }>(null);
  const [inventoryCode, setInventoryCode] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [confirmation, setConfirmation] = useState<{ id: string; action: Action } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    readReservations(subject, undefined, controller.signal)
      .then(result => { if (!controller.signal.aborted) setPage(result); })
      .catch(() => { if (!controller.signal.aborted) setError("Could not load your reservations."); });
    return () => controller.abort();
  }, [subject]);

  async function more() {
    if (!page?.nextCursor || busy) return;
    setBusy(true);
    setError("");
    try {
      const next = await readReservations(subject, page.nextCursor);
      if (!next) throw new Error();
      setPage({ ...next, reservations: [...page.reservations, ...next.reservations] });
    } catch {
      setError("Could not load more reservations.");
    } finally {
      setBusy(false);
    }
  }

  async function requestHold(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const inventoryId = inventoryCode.trim();
    const places = Number(quantity);
    if (busy || !page?.canHold || !/^[A-Za-z0-9_-]{1,100}$/.test(inventoryId) ||
        !Number.isInteger(places) || places < 1 || places > 100) return;
    const key = JSON.stringify([inventoryId, places]);
    if (draft.current?.key !== key) draft.current = { key, operationId: crypto.randomUUID() };
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const headers = { "X-Escapade-Subject": subject, "Content-Type": "application/json" };
      const response = await fetch(endpoint, {
        method: "POST", headers,
        body: JSON.stringify({ inventoryId, quantity: places, operationId: draft.current.operationId }),
      });
      if (!response.ok) {
        if (response.status >= 500) throw new Error();
        if (response.status === 409) {
          const { code } = await response.json();
          if (code === "hold_closed" || code === "hold_inventory_paused") {
            const refreshed = await readReservations(subject);
            if (!refreshed) throw new Error();
            setPage(refreshed);
            if (code === "hold_closed") draft.current = null;
            setError(code === "hold_inventory_paused" ? "Inventory is paused. You can still release your hold."
              : "The previous hold is closed. Request a new hold to check current availability.");
            return;
          }
        }
        setError("Could not hold those places. Check the code and availability.");
        return;
      }
      const refreshed = await readReservations(subject);
      if (!refreshed) throw new Error();
      setPage(refreshed);
      draft.current = null;
      setInventoryCode("");
      setQuantity("1");
      setMessage("Places held. Review the quote before confirming.");
    } catch {
      setError("Could not verify the hold. Retry with the same inventory code and quantity.");
    } finally {
      setBusy(false);
    }
  }

  async function apply(row: Reservation, action: Action) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const response = await fetch(endpoint, {
        method: action === "confirm" ? "PUT" : "DELETE",
        headers: { "X-Escapade-Subject": subject, "Content-Type": "application/json" },
        body: JSON.stringify({
          inventoryId: row.inventoryId, holdId: row.id, confirmed: true,
          ...(action === "confirm" ? { quote: { currency: row.quoteCurrency, totalMinor: row.quoteTotalMinor } } : { action }),
        }),
      });
      const refreshed = await readReservations(subject);
      if (!refreshed) throw new Error();
      setPage(refreshed);
      setConfirmation(null);
      if (!response.ok) {
        setError("The reservation could not be changed. Review its latest status.");
        return;
      }
      setMessage(action === "confirm" ? "Reservation confirmed." : action === "release" ? "Hold released." : "Reservation cancelled.");
    } catch {
      setError("Could not verify the change. Reload the planner before retrying.");
    } finally {
      setBusy(false);
    }
  }

  if (!page?.reservations.length && !page?.canHold && !error) return null;
  return <section aria-label="Internal reservations" className="card space-y-3 p-4">
    <h2 className="font-semibold">Internal reservations</h2>
    {error && <p role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    {page?.canHold && <form onSubmit={requestHold} className="space-y-2">
      <fieldset disabled={busy} className="flex flex-wrap items-end gap-2">
        <label>Internal inventory code
          <input name="inventoryCode" required maxLength={100} className="block rounded border px-2 py-1"
            value={inventoryCode} onChange={event => setInventoryCode(event.target.value)} />
        </label>
        <label>Places
          <input type="number" min={1} max={100} step={1} required className="block w-24 rounded border px-2 py-1"
            value={quantity} onChange={event => setQuantity(event.target.value)} />
        </label>
        <button type="submit" className="btn-primary">Request hold</button>
      </fieldset>
    </form>}
    <ul className="space-y-2">{page?.reservations.map(row => (
      <li key={row.id} className="space-y-2 border-b border-[var(--color-border)] pb-2">
        <p>{row.status} · {row.quantity} {row.quantity === 1 ? "place" : "places"}</p>
        {row.quoteCurrency && row.quoteTotalMinor !== null
          ? <p>Quoted total <LedgerAmount currency={row.quoteCurrency} amountMinor={row.quoteTotalMinor} /></p>
          : <p>Quote unavailable</p>}
        {row.status === "paused" && <p>Inventory is paused. This hold cannot be confirmed while inventory is paused.</p>}
        {(row.status === "held" || row.status === "paused") && <p>Hold expires <time dateTime={row.expiresAt}>{new Date(row.expiresAt).toLocaleString(locales)}</time></p>}
        {confirmation?.id === row.id
          ? <div className="space-y-2">
            <p>{confirmation.action === "confirm" ? "Accept the quoted total and confirm this internal reservation?" :
              confirmation.action === "release" ? "Release this hold and return its places to inventory?" :
                "Cancel this reservation and return its places to inventory?"}</p>
            <button className="btn-primary" type="button" disabled={busy}
              onClick={() => void apply(row, confirmation.action)}>Continue with {confirmation.action}</button>
            <button className="btn-secondary ml-2" type="button" disabled={busy}
              onClick={() => setConfirmation(null)}>Keep current status</button>
          </div>
          : <div className="flex flex-wrap gap-2">
            {row.status === "held" && row.quoteCurrency && row.quoteTotalMinor !== null &&
              <button className="btn-secondary" type="button" disabled={busy}
                onClick={() => setConfirmation({ id: row.id, action: "confirm" })}>{actionLabel.confirm}</button>}
            {(row.status === "held" || row.status === "paused") && <button className="btn-secondary" type="button" disabled={busy}
              onClick={() => setConfirmation({ id: row.id, action: "release" })}>{actionLabel.release}</button>}
            {row.status === "confirmed" && <button className="btn-secondary" type="button" disabled={busy}
              onClick={() => setConfirmation({ id: row.id, action: "cancel" })}>{actionLabel.cancel}</button>}
          </div>}
      </li>
    ))}</ul>
    {page?.nextCursor && <button type="button" className="btn-secondary" disabled={busy} onClick={() => void more()}>Load more reservations</button>}
  </section>;
}
