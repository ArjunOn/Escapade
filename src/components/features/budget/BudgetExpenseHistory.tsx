"use client";

import { LedgerAmount } from "@/components/features/budget/LedgerAmount";

import { useEffect, useState } from "react";
import { ExpenseSplitPreview } from "./ExpenseSplitPreview";

type Expense = { id: string; commitmentId: string | null; description: string | null; category: string | null; amountMinor: string; occurredAt: string };
type Page = { expenses: Expense[]; nextCursor: string | null };

async function loadExpenses(periodId: string, subject: string, cursor: string | null, signal?: AbortSignal): Promise<Page> {
  const url = "/api/v1/budgets/" + encodeURIComponent(periodId) + "/expenses";
  const response = await fetch(url + (cursor ? "?after=" + encodeURIComponent(cursor) : ""), {
    signal, cache: "no-store", headers: { "X-Escapade-Subject": subject },
  });
  if (!response.ok) throw new Error("Expense history unavailable");
  return response.json();
}

export function BudgetExpenseHistory({ periodId, subject, currency }: { periodId: string; subject: string; currency: string }) {
  const [page, setPage] = useState<Page | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    loadExpenses(periodId, subject, null, controller.signal)
      .then(data => { if (!controller.signal.aborted) setPage(data); })
      .catch(() => { if (!controller.signal.aborted) setError("Could not load expense history."); });
    return () => controller.abort();
  }, [periodId, subject]);

  async function more() {
    if (!page?.nextCursor || loadingMore) return;
    setLoadingMore(true);
    setError("");
    try {
      const next = await loadExpenses(periodId, subject, page.nextCursor);
      setPage({ expenses: [...page.expenses, ...next.expenses], nextCursor: next.nextCursor });
    } catch {
      setError("Could not load more expenses. Try again.");
    } finally { setLoadingMore(false); }
  }

  return <section aria-label="Expense history" className="space-y-2 border-t pt-3 text-sm">
    <h3 className="font-semibold">Expense history</h3>
    {error && <p role="alert">{error}</p>}
    {!page && !error && <p role="status">Loading expenses…</p>}
    {page?.expenses.length === 0 && <p>No expenses recorded for this budget.</p>}
    {page && <ul className="divide-y divide-[var(--color-border)]">
      {page.expenses.map(expense => <li key={expense.id} className="flex flex-wrap justify-between gap-2 py-2">
        <span>{expense.description || (expense.commitmentId ? "Commitment settlement" : "Direct expense")}</span>
        {expense.category && <span>{expense.category}</span>}
        <span><time dateTime={expense.occurredAt}>{expense.occurredAt.slice(0, 10)} UTC</time>
          {" · "}<LedgerAmount amountMinor={expense.amountMinor} currency={currency} /></span>
        <ExpenseSplitPreview title={expense.description || (expense.commitmentId ? "Commitment settlement" : "Direct expense")}
          amountMinor={expense.amountMinor} currency={currency} />
      </li>)}
    </ul>}
    {page?.nextCursor && <button type="button" className="btn-secondary" disabled={loadingMore}
      onClick={() => void more()}>{loadingMore ? "Loading…" : "Load more expenses"}</button>}
  </section>;
}
