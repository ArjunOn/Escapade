"use client";

import { LedgerAmount } from "@/components/features/budget/LedgerAmount";

import { useEffect, useState, type FormEvent } from "react";
import { GroupExpenseAllocationForm, loadExpenseGroups, type ExpenseGroupsPage } from "./GroupExpenseAllocationForm";
import { ExpenseSplitPreview } from "./ExpenseSplitPreview";

type Expense = { id: string; commitmentId: string | null; description: string | null; category: string | null;
  categoryRevision: number; amountMinor: string; occurredAt: string };
type Page = { expenses: Expense[]; nextCursor: string | null };

async function loadExpenses(periodId: string, subject: string, cursor: string | null, signal?: AbortSignal): Promise<Page> {
  const url = "/api/v1/budgets/" + encodeURIComponent(periodId) + "/expenses";
  const response = await fetch(url + (cursor ? "?after=" + encodeURIComponent(cursor) : ""), {
    signal, cache: "no-store", headers: { "X-Escapade-Subject": subject },
  });
  if (!response.ok) throw new Error("Expense history unavailable");
  return response.json();
}

export function BudgetExpenseHistory({ periodId, subject, currency, onCategoryChange }: {
  periodId: string; subject: string; currency: string; onCategoryChange: () => void;
}) {
  const [page, setPage] = useState<Page | null>(null);
  const [groups, setGroups] = useState<ExpenseGroupsPage | null>(null);
  const [splitExpenseId, setSplitExpenseId] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [savingCategory, setSavingCategory] = useState(false);
  const [stale, setStale] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void loadExpenseGroups(subject, undefined, controller.signal).then(result => {
      if (!controller.signal.aborted) setGroups(result);
    }).catch(() => undefined);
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

  async function saveCategory(event: FormEvent<HTMLFormElement>, expense: Expense) {
    event.preventDefault();
    if (savingCategory || stale) return;
    const category = String(new FormData(event.currentTarget).get("category") ?? "");
    setSavingCategory(true);
    setError("");
    try {
      const url = "/api/v1/budgets/" + encodeURIComponent(periodId) + "/expenses/" + encodeURIComponent(expense.id) + "/category";
      const response = await fetch(url, { method: "PATCH",
        headers: { "Content-Type": "application/json", "X-Escapade-Subject": subject },
        body: JSON.stringify({ category, expectedRevision: expense.categoryRevision }),
      });
      if (response.status === 409) {
        setStale(true);
        setError("This category changed elsewhere. Reload expense history before editing.");
      } else if (!response.ok) throw new Error("Category update unavailable");
      else onCategoryChange();
    } catch {
      setError("Could not save the category. Try again.");
    } finally {
      setSavingCategory(false);
    }
  }

  return <section aria-label="Expense history" className="space-y-2 border-t pt-3 text-sm">
    <h3 className="font-semibold">Expense history</h3>
    {error && <p role="alert">{error}</p>}
    {stale && <button type="button" className="btn-secondary" onClick={onCategoryChange}>Reload expense history</button>}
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
        {groups && (groups.groups.length > 0 || groups.nextCursor) && <div className="w-full">
          <button type="button" className="btn-secondary" aria-expanded={splitExpenseId === expense.id}
            onClick={() => setSplitExpenseId(previous => previous === expense.id ? null : expense.id)}>
            {splitExpenseId === expense.id ? "Close group split" : "Split with a private group"}
          </button>
          {splitExpenseId === expense.id && <GroupExpenseAllocationForm initial={groups} expenseId={expense.id}
            amountMinor={expense.amountMinor} currency={currency} subject={subject} />}
        </div>}
        {editingId === expense.id ? <form aria-label="Edit expense category" onSubmit={event => void saveCategory(event, expense)}>
          <label>Category <input name="category" defaultValue={expense.category ?? ""} maxLength={60}
            className="rounded border px-2 py-1" disabled={savingCategory || stale} /></label>
          <button type="submit" className="btn-secondary" disabled={savingCategory || stale}>Save category</button>
          <button type="button" className="btn-secondary" disabled={savingCategory} onClick={() => setEditingId(null)}>Cancel category edit</button>
        </form> : <button type="button" className="btn-secondary" disabled={editingId !== null || stale}
          onClick={() => { setError(""); setEditingId(expense.id); }}>Edit category</button>}
      </li>)}
    </ul>}
    {page?.nextCursor && <button type="button" className="btn-secondary" disabled={loadingMore}
      onClick={() => void more()}>{loadingMore ? "Loading…" : "Load more expenses"}</button>}
  </section>;
}
