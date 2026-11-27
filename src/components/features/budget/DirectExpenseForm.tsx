"use client";

import { useRef, useState, type FormEvent } from "react";
import { amountInputToMinor, ledgerCurrencyUnit } from "@/lib/budget-display";

export function DirectExpenseForm({ periodId, subject, currency, onSaved }: {
  periodId: string; subject: string; currency: string; onSaved: () => void;
}) {
  const pending = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [locked, setLocked] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    setSaved(false);
    setError("");
    if (!pending.current) {
      const fields = new FormData(form);
      const amountMinor = amountInputToMinor(String(fields.get("amount") ?? ""), currency);
      const date = String(fields.get("date") ?? "");
      if (!amountMinor || amountMinor === "0" || !date) {
        setError("Enter a positive amount and an expense date.");
        return;
      }
      pending.current = JSON.stringify({
        operationId: crypto.randomUUID(), amountMinor, occurredAt: date + "T00:00:00.000Z",
        description: String(fields.get("description") ?? ""),
        category: String(fields.get("category") ?? ""),
      });
    }
    setBusy(true);
    setLocked(true);
    try {
      const response = await fetch("/api/v1/budgets/" + encodeURIComponent(periodId) + "/expenses", {
        method: "POST", headers: { "Content-Type": "application/json", "X-Escapade-Subject": subject },
        body: pending.current,
      });
      if (response.ok) {
        pending.current = null;
        setLocked(false);
        form.reset();
        setSaved(true);
        onSaved();
      } else if (response.status === 400 || response.status === 404) {
        pending.current = null;
        setLocked(false);
        setError("Check the expense details and choose a date within this budget.");
      } else {
        setError("Could not confirm the expense. Retry the same save.");
      }
    } catch {
      setError("Connection interrupted. Retry the same save.");
    } finally {
      setBusy(false);
    }
  }

  return <form aria-label="Direct expense" onSubmit={submit} className="space-y-2 border-t pt-3 text-sm">
    <h3 className="font-semibold">Record a direct expense</h3>
    <fieldset disabled={locked} className="grid gap-2 sm:grid-cols-3">
      <label>Amount ({ledgerCurrencyUnit(currency)})
        <input name="amount" required inputMode="decimal" className="block w-full rounded border px-2 py-1" />
      </label>
      <label>Expense date (UTC)
        <input name="date" required type="date" className="block w-full rounded border px-2 py-1" />
      </label>
      <label>Description (optional)
        <input name="description" maxLength={160} className="block w-full rounded border px-2 py-1" />
      </label>
      <label>Category (optional)
        <input name="category" maxLength={60} className="block w-full rounded border px-2 py-1" />
      </label>
    </fieldset>
    {error && <p role="alert">{error}</p>}
    {saved && <p role="status">Direct expense recorded.</p>}
    <button type="submit" disabled={busy} className="btn-secondary">
      {busy ? "Saving…" : locked ? "Retry expense save" : "Save direct expense"}
    </button>
  </form>;
}
