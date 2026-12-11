"use client";

import { LedgerAmount } from "@/components/features/budget/LedgerAmount";

import { useEffect, useState, type FormEvent } from "react";
import { GroupExpenseAllocationForm, loadExpenseGroups, type ExpenseGroupsPage } from "./GroupExpenseAllocationForm";
import { ExpenseSplitPreview } from "./ExpenseSplitPreview";

type Expense = { id: string; commitmentId: string | null; description: string | null; category: string | null;
  categoryRevision: number; amountMinor: string; occurredAt: string };
type Page = { expenses: Expense[]; nextCursor: string | null };
class StaleExpenseCursor extends Error {}

async function loadExpenses(periodId: string, subject: string, cursor: string | null, category: string | null, signal?: AbortSignal): Promise<Page> {
  const url = "/api/v1/budgets/" + encodeURIComponent(periodId) + "/expenses";
  const query = new URLSearchParams();
  if (cursor) query.set("after", cursor);
  if (category !== null) query.set("category", category);
  const response = await fetch(url + (query.size ? "?" + query : ""), {
    signal, cache: "no-store", headers: { "X-Escapade-Subject": subject },
  });
  if (!response.ok) {
    if (cursor && response.status === 400 && (await response.json().catch(() => null))?.code === "invalid_cursor") {
      throw new StaleExpenseCursor();
    }
    throw new Error("Expense history unavailable");
  }
  return response.json();
}

export function BudgetExpenseHistory({ periodId, subject, currency, categoryFilter, onFilter, onCategoryChange }: {
  periodId: string; subject: string; currency: string; categoryFilter: string | null;
  onFilter: (category: string | null) => void; onCategoryChange: () => void;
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
    return () => controller.abort();
  }, [subject]);

  useEffect(() => {
    const controller = new AbortController();
    loadExpenses(periodId, subject, null, categoryFilter, controller.signal)
      .then(data => { if (!controller.signal.aborted) setPage(data); })
      .catch(() => { if (!controller.signal.aborted) setError("Could not load expense history."); });
    return () => controller.abort();
  }, [periodId, subject, categoryFilter]);

  async function more() {
    if (!page?.nextCursor || loadingMore || stale) return;
    setLoadingMore(true);
    setError("");
    try {
      const next = await loadExpenses(periodId, subject, page.nextCursor, categoryFilter);
      setPage({ expenses: [...page.expenses, ...next.expenses.filter(expense => !page.expenses.some(item => item.id === expense.id))], nextCursor: next.nextCursor });
    } catch (error) {
      if (error instanceof StaleExpenseCursor) {
        setStale(true);
        setError("Expense history changed. Reload it to continue with this category.");
      } else {
        setError("Could not load more expenses. Try again.");
      }
    } finally { setLoadingMore(false); }
  }

  function filterHistory(category: string | null) {
    if (category === categoryFilter || loadingMore || savingCategory) return;
    onFilter(category);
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
    <form aria-label="Filter expenses" className="flex flex-wrap items-end gap-2" onSubmit={event => {
      event.preventDefault();
      filterHistory(String(new FormData(event.currentTarget).get("historyCategory") ?? "").trim());
    }}>
      <label>Category filter
        <input key={categoryFilter} name="historyCategory" placeholder="Blank for uncategorized" maxLength={60} defaultValue={categoryFilter ?? ""}
          className="ml-2 rounded border px-2 py-1" disabled={loadingMore || savingCategory} />
      </label>
      <button type="submit" className="btn-secondary" disabled={loadingMore || savingCategory}>Filter expenses</button>
      {categoryFilter !== null && <button type="button" className="btn-secondary" disabled={loadingMore || savingCategory}
        onClick={() => filterHistory(null)}>Show all expenses</button>}
    </form>
    <p>{categoryFilter === null ? "All categories" : categoryFilter === "" ? "Uncategorized expenses" : `Category: ${categoryFilter}`}</p>
    {error && <p role="alert">{error}</p>}
    {(stale || (error && !page)) && <button type="button" className="btn-secondary" onClick={onCategoryChange}>Reload expense history</button>}
    {!page && !error && <p role="status">Loading expenses…</p>}
    {page?.expenses.length === 0 && <p>{categoryFilter === null ? "No expenses recorded for this budget." : "No expenses match this category."}</p>}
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
    {page?.nextCursor && <button type="button" className="btn-secondary" disabled={loadingMore || stale}
      onClick={() => void more()}>{loadingMore ? "Loading…" : "Load more expenses"}</button>}
  </section>;
}
