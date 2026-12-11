"use client";

import { LedgerAmount } from "@/components/features/budget/LedgerAmount";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { BudgetCommitments } from "./BudgetCommitments";
import { DirectExpenseForm } from "./DirectExpenseForm";
import { BudgetExpenseHistory } from "./BudgetExpenseHistory";
import { BudgetLedgerExport } from "./BudgetLedgerExport";
import { amountInputToMinor, ledgerCurrencies } from "@/lib/budget-display";

type Period = { id: string; currency: string; startsAt: string; endsAt: string; limitMinor: string };
type Summary = Period & { spentMinor: string; outstandingMinor: string; remainingMinor: string };
type Balance = { budget: Summary; pace: { projectedMinor: string } | null;
  categories: { category: string | null; spentMinor: string }[] };
type BudgetPage = { budgets: Period[]; nextCursor: string | null };

const inputClass = "w-full rounded-lg border border-[var(--color-border)] px-3 py-2 text-sm";

async function loadPeriods(cursor?: string, signal?: AbortSignal): Promise<BudgetPage> {
  const query = cursor ? "?after=" + encodeURIComponent(cursor) : "";
  const response = await fetch("/api/v1/budgets" + query, { signal, cache: "no-store" });
  if (!response.ok) throw new Error("Could not load synced budgets.");
  return response.json();
}

function periodLabel(period: Period) {
  return period.currency + " · " + period.startsAt.slice(0, 10) + " to " + period.endsAt.slice(0, 10);
}

export function SyncedBudgetPanel({ subject }: { subject: string }) {
  const [periods, setPeriods] = useState<Period[]>([]);
  const [selected, setSelected] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [listError, setListError] = useState("");
  const [formError, setFormError] = useState("");
  const [historyFilter, setHistoryFilter] = useState<{ periodId: string; category: string | null } | null>(null);
  const categoryFilter = historyFilter?.periodId === selected ? historyFilter.category : null;
  function selectHistoryCategory(category: string | null) {
    setHistoryFilter({ periodId: selected, category });
  }

  const [summaryRevision, setSummaryRevision] = useState(0);
  const [summaryState, setSummaryState] = useState<{ id: string; value?: Balance }>({ id: "" });

  useEffect(() => {
    const controller = new AbortController();
    loadPeriods(undefined, controller.signal).then(page => {
      if (controller.signal.aborted) return;
      setPeriods(page.budgets);
      setSelected(page.budgets[0]?.id ?? "");
      setCursor(page.nextCursor);
    }).catch(() => {
      if (!controller.signal.aborted) setListError("Could not load synced budgets. Reload to try again.");
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    fetch("/api/v1/budgets/" + encodeURIComponent(selected) + "/summary", {
      signal: controller.signal, cache: "no-store",
    }).then(async response => {
      if (!response.ok) throw new Error("Could not load the balance.");
      const balance: Balance = await response.json();
      if (!controller.signal.aborted) setSummaryState({ id: selected, value: balance });
    }).catch(() => {
      if (!controller.signal.aborted) setSummaryState({ id: selected });
    });
    return () => controller.abort();
  }, [selected, summaryRevision]);

  async function morePeriods() {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    setListError("");
    try {
      const page = await loadPeriods(cursor);
      setPeriods(items => [...items, ...page.budgets.filter(row => !items.some(item => item.id === row.id))]);
      setCursor(page.nextCursor);
    } catch {
      setListError("Could not load more budgets. Try again.");
    } finally {
      setLoadingMore(false);
    }
  }

  async function createPeriod(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const start = String(values.get("start") ?? "");
    const end = String(values.get("end") ?? "");
    const limitMinor = amountInputToMinor(String(values.get("limit") ?? ""), currency);
    if (limitMinor === null || !start || !end || start >= end) {
      setFormError("Enter a valid amount for the selected currency and an end date after the start date.");
      return;
    }

    setSaving(true);
    setFormError("");
    try {
      const response = await fetch("/api/v1/budgets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currency, limitMinor, startsAt: start + "T00:00:00.000Z", endsAt: end + "T00:00:00.000Z",
        }),
      });
      const data: { code?: string; budget?: Period } = await response.json();
      if (!response.ok || !data.budget) {
        setFormError(data.code === "budget_already_exists"
          ? "A budget with different limits already exists for these dates."
          : "Could not save the budget. Try again.");
        return;
      }

      const budget = data.budget;
      setPeriods(items => items.some(item => item.id === budget.id) ? items : [...items, budget]);
      setSelected(budget.id);
      form.reset();
    } catch {
      setFormError("Could not save the budget. Try again.");
    } finally {
      setSaving(false);
    }
  }

  const balance = summaryState.id === selected ? summaryState.value : undefined;
  const summary = balance?.budget;

  return (
    <section className="card space-y-4 p-5" aria-labelledby="synced-budget-heading">
      <h2 id="synced-budget-heading" className="text-sm font-semibold">Synced budgets</h2>
      <p className="text-sm text-[var(--color-text-secondary)]">Synced balances include expenses and commitments saved to the selected budget. Your browser budget appears below.</p>

      {loading && <p role="status" className="text-sm">Loading synced budgets…</p>}
      {listError && <p role="alert" className="text-sm text-[var(--color-text-error)]">{listError}</p>}
      {!loading && !listError && periods.length === 0 && <p className="text-sm">No synced budgets yet.</p>}
      {periods.length > 0 && (
        <label className="block space-y-1 text-sm">
          <span>Budget period</span>
          <select value={selected} onChange={event => setSelected(event.target.value)} className={inputClass}>
            {periods.map(period => <option key={period.id} value={period.id}>{periodLabel(period)}</option>)}
          </select>
        </label>
      )}
      {cursor && <button type="button" className="btn-secondary" disabled={loadingMore} onClick={morePeriods}>
        {loadingMore ? "Loading…" : "Load more periods"}
      </button>}

      {selected && !summary && (summaryState.id === selected
        ? <p role="alert" className="text-sm text-[var(--color-text-error)]">Could not load this budget balance.</p>
        : <p role="status" className="text-sm">Loading balance…</p>)}
      {summary && (
        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          {[
            ["Limit", summary.limitMinor], ["Spent", summary.spentMinor],
            ["Committed", summary.outstandingMinor], ["Remaining", summary.remainingMinor],
          ].map(([label, amount]) => <div key={label} className="min-w-0">
            <dt className="text-[var(--color-text-secondary)]">{label}</dt>
            <dd className="break-words font-semibold"><LedgerAmount amountMinor={amount} currency={summary.currency} /></dd>
          </div>)}
        </dl>
      )}
      {summary && balance?.pace && <p className="text-sm">
        Projected spending at the current pace{" "}
        <strong><LedgerAmount amountMinor={balance.pace.projectedMinor} currency={summary.currency} /></strong>.
        Based on expenses incurred so far.
      </p>}
      {summary && balance?.categories.length ? <section aria-label="Spending by category" className="space-y-2 text-sm">
        <h3 className="font-semibold">Spending by category</h3>
        {balance.categories.length === 25 && <p>Showing up to 25 categories by spending.</p>}
        <dl className="grid gap-2 sm:grid-cols-2">
          {balance.categories.map(({ category, spentMinor }) => <div key={category === null ? "untagged" : "category:" + category}>
            <dt>{category ?? "Uncategorized"}</dt>
            <dd><LedgerAmount amountMinor={spentMinor} currency={summary.currency} /></dd>
            <dd>
              <a href="#budget-expense-history" className="underline"
                onClick={() => selectHistoryCategory(category ?? "")}>View {category ?? "uncategorized"} expenses</a>
            </dd>
          </div>)}
        </dl>
      </section> : null}

      {summary && <DirectExpenseForm key={"expense:" + selected} periodId={selected} subject={subject}
        currency={summary.currency} onSaved={() => setSummaryRevision(value => value + 1)} />}
      {summary && <div id="budget-expense-history" tabIndex={-1}>
        <BudgetExpenseHistory key={JSON.stringify([selected, summaryRevision, categoryFilter])}
          periodId={selected} subject={subject} currency={summary.currency}
          categoryFilter={categoryFilter} onFilter={selectHistoryCategory}
          onCategoryChange={() => setSummaryRevision(value => value + 1)} />
      </div>}
      {summary && <BudgetLedgerExport key={"export:" + selected} periodId={selected} subject={subject} />}
      {selected && <BudgetCommitments key={"commitments:" + selected} periodId={selected}
        currency={periods.find(period => period.id === selected)?.currency ?? ""}
        onChange={() => setSummaryRevision(value => value + 1)} />}

      <form onSubmit={createPeriod} className="space-y-3 border-t border-[var(--color-border)] pt-4">
        <h3 className="text-sm font-semibold">Create a synced budget</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm"><span>First date (UTC)</span><input required name="start" type="date" className={inputClass} /></label>
          <label className="space-y-1 text-sm"><span>End date (exclusive, UTC)</span><input required name="end" type="date" className={inputClass} /></label>
          <label className="space-y-1 text-sm"><span>Currency</span>
            <select name="currency" className={inputClass} value={currency} disabled={saving} onChange={event => setCurrency(event.target.value)}>
              {ledgerCurrencies.map(code => <option key={code} value={code}>{code}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-sm"><span>Limit ({currency})</span><input required name="limit" inputMode="decimal" className={inputClass} /></label>
        </div>
        {formError && <p role="alert" className="text-sm text-[var(--color-text-error)]">{formError}</p>}
        <button type="submit" disabled={saving || loading} className="btn-primary">
          {saving ? "Saving…" : "Create budget"}
        </button>
      </form>
    </section>
  );
}
