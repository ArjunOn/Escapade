"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { amountInputToMinor, ledgerCurrencyUnit, minorToAmountInput } from "@/lib/budget-display";

type Commitment = { id: string; amountMinor: string; status: "outstanding" | "settled" | "cancelled" };
type Page = { commitments: Commitment[]; nextCursor: string | null };

export function BudgetCommitments({ periodId, currency, onChange }: {
  periodId: string;
  currency: string;
  onChange: () => void;
}) {
  const path = "/api/v1/budgets/" + encodeURIComponent(periodId);
  const [rows, setRows] = useState<Commitment[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [action, setAction] = useState<{ row: Commitment; type: "cancel" | "settle" } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch(path + "/commitments", { signal: controller.signal, cache: "no-store" }).then(async response => {
      if (!response.ok) throw new Error("Commitment list unavailable");
      const page: Page = await response.json();
      if (controller.signal.aborted) return;
      setRows(page.commitments);
      setCursor(page.nextCursor);
    }).catch(() => {
      if (!controller.signal.aborted) setError("Could not load commitments.");
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [path, revision]);

  async function loadMore() {
    if (!cursor || busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(path + "/commitments?after=" + encodeURIComponent(cursor), { cache: "no-store" });
      if (!response.ok) throw new Error("Commitment list unavailable");
      const page: Page = await response.json();
      setRows(existing => [...existing, ...page.commitments]);
      setCursor(page.nextCursor);
    } catch {
      setError("Could not load more commitments. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!action || busy) return;
    const values = new FormData(event.currentTarget);
    const date = String(values.get("date") ?? "");
    const category = String(values.get("category") ?? "");
    const amountMinor = amountInputToMinor(String(values.get("amount") ?? ""), currency);
    const cancelling = action.type === "cancel";
    if (!cancelling && (!date || amountMinor === null || amountMinor === "0")) {
      setError("Enter the date and a positive amount in " + ledgerCurrencyUnit(currency) + ".");
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = cancelling
        ? await fetch(path + "/commitments/" + encodeURIComponent(action.row.id), { method: "DELETE" })
        : await fetch(path + "/expenses", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            commitmentId: action.row.id, amountMinor, occurredAt: date + "T00:00:00.000Z", category,
          }),
        });
      if (response.status === 409) {
        setAction(null);
        setMessage("This commitment changed. The list and balance have been refreshed.");
        setLoading(true);
        setRevision(value => value + 1);
        onChange();
        return;
      }
      if (!response.ok) {
        setError(response.status === 400 ? "Check the category and choose an expense date within the budget period (UTC)."
          : "Could not save the change. Retry with the same details.");
        return;
      }
      setRows(existing => existing.map(row => row.id === action.row.id
        ? { ...row, status: cancelling ? "cancelled" : "settled" } : row));
      setAction(null);
      setMessage(cancelling ? "Commitment cancelled. The funds are available again." : "Expense recorded.");
      onChange();
    } catch {
      setError("Connection interrupted. Retry with the same details.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3 border-t border-[var(--color-border)] pt-4" aria-label="Budget commitments">
      <h3 className="text-sm font-semibold">Commitments</h3>
      {loading && <p role="status" className="text-sm">Loading commitments…</p>}
      {error && <p role="alert" className="text-sm text-[var(--color-text-error)]">{error}</p>}
      {message && <p role="status" className="text-sm">{message}</p>}
      {!loading && !error && !rows.length && <p className="text-sm">No commitments for this period.</p>}
      <ul className="divide-y divide-[var(--color-border)]">
        {rows.map(row => <li key={row.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
          <span className="font-medium"><LedgerAmount amountMinor={row.amountMinor} currency={currency} /></span>
          <span className="capitalize text-[var(--color-text-secondary)]">{row.status}</span>
          <span className="text-xs text-[var(--color-text-secondary)]" title={row.id}>#{row.id.slice(-8)}</span>
          {row.status === "outstanding" && <div className="ml-auto flex flex-wrap gap-2">
            <button type="button" disabled={busy} className="btn-secondary" onClick={() => {
              setError(""); setMessage(""); setAction({ row, type: "settle" });
            }}>Record expense</button>
            <button type="button" disabled={busy} className="btn-secondary" onClick={() => {
              setError(""); setMessage(""); setAction({ row, type: "cancel" });
            }}>Cancel commitment</button>
          </div>}
        </li>)}
      </ul>
      {cursor && <button type="button" disabled={busy || loading} className="btn-secondary" onClick={loadMore}>Load more commitments</button>}
      {action && <form key={action.row.id + action.type} className="space-y-3 rounded-lg border border-[var(--color-border)] p-3" onSubmit={apply}>
        <p className="text-sm font-medium">{action.type === "cancel" ? "Release" : "Settle"} <LedgerAmount amountMinor={action.row.amountMinor} currency={currency} /> from commitment #{action.row.id.slice(-8)}</p>
        {action.type === "settle" && <div className="grid gap-2 sm:grid-cols-2">
          <label className="block text-sm">Amount paid ({ledgerCurrencyUnit(currency)})
            <input name="amount" required inputMode="decimal" disabled={busy}
              defaultValue={minorToAmountInput(action.row.amountMinor, currency)}
              className="block w-full rounded border border-[var(--color-border)] px-2 py-1" />
          </label>
          <label className="block text-sm">Expense date (UTC)
            <input name="date" type="date" required disabled={busy} className="block w-full rounded border border-[var(--color-border)] px-2 py-1" />
          </label>
          <label className="block text-sm">Settlement category (optional)
            <input name="category" maxLength={60} disabled={busy}
              className="block w-full rounded border border-[var(--color-border)] px-2 py-1" />
          </label>
        </div>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={busy} className="btn-primary">{busy ? "Saving…" : action.type === "cancel" ? "Confirm cancellation" : "Save expense"}</button>
          <button type="button" disabled={busy} className="btn-secondary" onClick={() => setAction(null)}>Back</button>
        </div>
      </form>}
    </section>
  );
}

import { LedgerAmount } from "@/components/features/budget/LedgerAmount";
