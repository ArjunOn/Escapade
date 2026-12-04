"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { amountInputToMinor, ledgerCurrencyUnit } from "@/lib/budget-display";

type Period = { id: string; startsAt: string; endsAt: string; currency: string };

export function LinkSlotBudget({ slot, onSaved, onClose }: {
  slot: { id: string; startsAt: string; endsAt: string };
  onSaved: () => void;
  onClose: () => void;
}) {
  const [periods, setPeriods] = useState<Period[]>([]);
  const [periodId, setPeriodId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const retry = useRef<{ periodId: string; amountMinor: string; id: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const matches: Period[] = [];
      let cursor: string | null = null;
      do {
        const query: string = cursor ? "?after=" + encodeURIComponent(cursor) : "";
        const response = await fetch("/api/v1/budgets" + query, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error("Budget list unavailable");
        const page: { budgets: Period[]; nextCursor: string | null } = await response.json();
        matches.push(...page.budgets.filter(period =>
          period.startsAt <= slot.startsAt && period.endsAt >= slot.endsAt));
        cursor = page.nextCursor;
      } while (cursor && !controller.signal.aborted);
      if (!controller.signal.aborted) setPeriods(matches);
    }
    load().catch(() => {
      if (!controller.signal.aborted) setError("Could not load matching budgets.");
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [slot.startsAt, slot.endsAt]);

  const period = periods.find(row => row.id === periodId);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const fields = new FormData(event.currentTarget);
    const amountMinor = period ? amountInputToMinor(String(fields.get("amount") ?? ""), period.currency) : null;
    if (amountMinor === null || amountMinor === "0") {
      setError("Choose a budget and enter a positive amount in its currency.");
      return;
    }
    const operationId = retry.current?.periodId === periodId && retry.current.amountMinor === amountMinor
      ? retry.current.id : crypto.randomUUID();
    retry.current = { periodId, amountMinor, id: operationId };
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/v1/budgets/" + encodeURIComponent(periodId) + "/commitments", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plannerSlotId: slot.id, operationId, amountMinor }),
      });
      if (!response.ok) {
        setError(response.status === 409 ? "The schedule or commitment changed. Close and refresh the schedule."
          : "Could not link the budget. Retry with the same details.");
        return;
      }
      onSaved();
    } catch {
      setError("Connection interrupted. Retry with the same details.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="w-full space-y-2 rounded-lg border border-[var(--color-border)] p-3">
      {loading && <p role="status">Loading matching budgets…</p>}
      {!loading && !error && !periods.length && <p>No synced budget covers this activity.</p>}
      {error && <p role="alert" className="text-[var(--color-text-error)]">{error}</p>}
      {periods.length > 0 && <fieldset disabled={saving} className="grid gap-2 sm:grid-cols-2">
        <label>Budget period
          <select name="period" required value={periodId} onChange={event => setPeriodId(event.target.value)} className="block w-full rounded border px-2 py-1">
            <option value="">Choose a budget</option>
            {periods.map(period => <option value={period.id} key={period.id}>
              {period.currency} · {period.startsAt.slice(0, 10)} to {period.endsAt.slice(0, 10)} UTC
            </option>)}
          </select>
        </label>
        <label>Planned cost{period ? ` (${ledgerCurrencyUnit(period.currency)})` : ""}
          <input key={period?.id} name="amount" required disabled={!period} inputMode="decimal" className="block w-full rounded border px-2 py-1" />
        </label>
      </fieldset>}
      <div className="flex gap-2">
        {periods.length > 0 && <button type="submit" disabled={saving} className="btn-primary">{saving ? "Saving…" : "Save commitment"}</button>}
        <button type="button" disabled={saving} className="btn-secondary" onClick={onClose}>Close</button>
      </div>
    </form>
  );
}
