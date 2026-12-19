"use client";

import { useCurrentPlannerWeek } from "@/lib/planner-week-preference";
import { expensesInRange, formatUsdAmount, parseBrowserUsd, sumUsd, summarizeUsdBudget, usdAmountInput } from "@/lib/usd-budget";
import { useState, useMemo } from "react";
import { SyncedBudgetPanel } from "@/components/features/budget/SyncedBudgetPanel";
import { useAuth } from "@/contexts/AuthContext";
import { useAppStore } from "@/store";
import { cn } from "@/lib/utils";
import { Plus, Trash2, DollarSign, Edit2, Check, X } from "lucide-react";
import { format } from "date-fns";
import type { Category } from "@/lib/types";

const CAT_COLORS: Record<string, string> = {
  Events:"#1a73e8", Relaxation:"#60a5fa", Social:"#34d399",
  Outdoor:"#86efac", Sports:"#f87171", Budget:"#fbbf24",
  Traveling:"#f97316", Other:"#9aa0a6",
};

const CATEGORIES: Category[] = ["Events","Relaxation","Social","Outdoor","Sports","Traveling","Budget","Other"];

import { useToast } from "@/components/ui/Toast";

export default function BudgetPage() {
  const { user, loading } = useAuth();
  const subject = useAppStore(state => state.currentSubject);
  if (loading || (user && user.id !== subject)) return <p role="status">Loading budget…</p>;
  if (!user) return <p>Sign in to view your budget.</p>;
  return <AccountBudget key={user.id} subject={user.id} />;
}

function AccountBudget({ subject }: { subject: string }) {
  const { expenses, weeklySavingsGoal, setWeeklySavingsGoal, addExpense, removeExpense } = useAppStore();
  const { toast } = useToast();
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalInput, setGoalInput] = useState(usdAmountInput(weeklySavingsGoal || 0));
  const [goalError, setGoalError] = useState("");
  const [expenseError, setExpenseError] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ amount: "", category: "Events" as Category, description: "", date: format(new Date(), "yyyy-MM-dd") });

  const currentWeek = useCurrentPlannerWeek();
  const weeklyExpenses = useMemo(() => expensesInRange(expenses, currentWeek), [expenses, currentWeek]);
  const { totalSpent, remaining } = useMemo(
    () => summarizeUsdBudget(weeklySavingsGoal, weeklyExpenses), [weeklySavingsGoal, weeklyExpenses]);
  const pct = weeklySavingsGoal > 0 ? Math.min((totalSpent / weeklySavingsGoal) * 100, 100) : 0;

  const byCategory = useMemo(() => {
    const groups = new Map<Category, number[]>();
    for (const { category, amount } of weeklyExpenses) {
      const values = groups.get(category) ?? [];
      values.push(amount);
      groups.set(category, values);
    }
    return Array.from(groups, ([category, values]) => [category, sumUsd(values)] as const)
      .sort((a, b) => b[1] - a[1]);
  }, [weeklyExpenses]);

  function saveGoal(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amount = parseBrowserUsd(goalInput);
    if (amount === null) {
      setGoalError("Enter a nonnegative USD amount in dollars and cents.");
      return;
    }
    setWeeklySavingsGoal(amount);
    setEditingGoal(false);
  }

  const submit = () => {
    const amt = parseBrowserUsd(form.amount);
    if (amt === null || amt <= 0) {
      setExpenseError("Enter a positive USD amount in dollars and cents.");
      return;
    }
    addExpense({ amount: amt, category: form.category, description: form.description, date: form.date });
    toast(`$${amt.toFixed(2)} expense added`);
    setShowAdd(false);
    setForm({ amount: "", category: "Events", description: "", date: format(new Date(), "yyyy-MM-dd") });
  };

  return (
    <div className="space-y-5 max-w-3xl">
      <h1 className="page-header">Budget</h1>
      <SyncedBudgetPanel subject={subject} />

      {/* Budget Overview Card */}
      <div className="card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">Browser budget this week</h2>
          {editingGoal ? (
            <form className="flex flex-wrap items-center gap-2" onSubmit={saveGoal}>
              <span aria-hidden="true" className="text-sm text-[var(--color-text-secondary)]">$</span>
              <input inputMode="decimal" value={goalInput} aria-label="Browser weekly budget in USD"
                aria-invalid={Boolean(goalError)} onChange={e => { setGoalInput(e.target.value); setGoalError(""); }}
                className="w-24 px-2 py-1 border border-[var(--color-primary)] rounded-lg text-sm focus:outline-none"
                autoFocus />
              <button type="submit" aria-label="Save browser weekly budget" className="p-1 text-[var(--color-text-success)]"><Check className="w-4 h-4" /></button>
              <button type="button" onClick={() => setEditingGoal(false)} aria-label="Cancel budget edit"
                className="p-1 text-[var(--color-text-muted)]"><X className="w-4 h-4" /></button>
              {goalError && <p className="basis-full text-sm" role="alert">{goalError}</p>}
            </form>
          ) : (
            <button aria-label="Edit browser weekly budget"
              onClick={() => { setGoalInput(usdAmountInput(weeklySavingsGoal)); setGoalError(""); setEditingGoal(true); }}
              className="flex items-center gap-1 text-sm text-[var(--color-primary)] font-medium">
              <Edit2 className="w-3.5 h-3.5" /> {formatUsdAmount(weeklySavingsGoal)}
            </button>
          )}
        </div>

        {/* Big numbers */}
        <div className="grid grid-cols-3 gap-4">
          <div className="text-center">
            <p className="text-2xl font-medium text-[var(--color-text-primary)]">{formatUsdAmount(totalSpent)}</p>
            <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">spent</p>
          </div>
          <div className="text-center">
            <p className={cn("text-2xl font-medium", remaining === 0 ? "text-[var(--color-text-error)]" : "text-[var(--color-text-success)]")}>
              {formatUsdAmount(remaining)}
            </p>
            <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">remaining</p>
          </div>
          <div className="text-center">
            <p className="text-2xl font-medium text-[var(--color-text-primary)]">{pct.toFixed(0)}%</p>
            <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">used</p>
          </div>
        </div>

        {/* Progress bar */}
        <div className="h-3 bg-[var(--color-bg-alt)] rounded-full overflow-hidden">
          <div className="h-full rounded-full transition-all duration-700"
            style={{ width: `${pct}%`, background: pct > 90 ? "var(--color-error)" : pct > 70 ? "var(--color-warning)" : "var(--color-primary)" }} />
        </div>
      </div>

      {/* Category breakdown */}
      {byCategory.length > 0 && (
        <div className="card p-4 space-y-3">
          <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">This week by category</h2>
          {byCategory.map(([cat, amt]) => (
            <div key={cat} className="flex items-center gap-3">
              <div className="w-3 h-3 rounded-full flex-shrink-0" style={{ background: CAT_COLORS[cat] || "#9aa0a6" }} />
              <div className="flex-1">
                <div className="flex justify-between text-xs font-medium text-[var(--color-text-primary)] mb-1">
                  <span>{cat}</span><span>{formatUsdAmount(amt)}</span>
                </div>
                <div className="h-1.5 bg-[var(--color-bg-alt)] rounded-full overflow-hidden">
                  <div className="h-full rounded-full" style={{ width: `${(amt / totalSpent) * 100}%`, background: CAT_COLORS[cat] || "#9aa0a6" }} />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Expenses list */}
      <div className="card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">Transactions</h2>
          <button onClick={() => { setExpenseError(""); setShowAdd(true); }} className="flex items-center gap-1.5 btn-primary text-xs rounded-full px-3 py-1.5">
            <Plus className="w-3.5 h-3.5" /> Add Expense
          </button>
        </div>

        {expenses.length === 0 ? (
          <div className="py-8 text-center">
            <DollarSign className="w-8 h-8 text-[var(--color-text-muted)] mx-auto mb-2" />
            <p className="text-sm text-[var(--color-text-secondary)]">No expenses yet. Add your first one!</p>
          </div>
        ) : (
          <div className="space-y-1">
            {[...expenses].reverse().map(exp => (
              <div key={exp.id} className="flex items-center gap-3 py-2 px-3 rounded-xl hover:bg-[var(--color-bg-alt)] group">
                <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: CAT_COLORS[exp.category] || "#9aa0a6" }} />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-[var(--color-text-primary)] truncate">{exp.description || exp.category}</p>
                  <p className="text-xs text-[var(--color-text-secondary)]">{exp.category} · {exp.date}</p>
                </div>
                <span className="text-sm font-semibold text-[var(--color-text-error)]">-{formatUsdAmount(exp.amount)}</span>
                <button onClick={() => { removeExpense(exp.id); toast("Expense removed", "info"); }} className="opacity-0 group-hover:opacity-100 p-1.5 rounded-full text-[var(--color-text-error)] hover:bg-[var(--color-bg-hover)]">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add Expense Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="browser-expense-heading" className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 space-y-4">
            <h3 id="browser-expense-heading" className="text-base font-semibold text-[var(--color-text-primary)]">Add Expense</h3>
            <div className="space-y-3">
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-[var(--color-text-muted)]">$</span>
                <input inputMode="decimal" aria-label="Browser expense amount in USD" placeholder="0.00" value={form.amount}
                  aria-invalid={Boolean(expenseError)} onChange={e => { setForm(f => ({ ...f, amount: e.target.value })); setExpenseError(""); }}
                  className="w-full pl-7 pr-3 py-2.5 rounded-xl border border-[var(--color-border)] text-lg font-medium focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]" />
              </div>
              {expenseError && <p className="text-sm" role="alert">{expenseError}</p>}
              <select value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value as Category }))}
                className="w-full px-3 py-2 rounded-xl border border-[var(--color-border)] text-sm focus:outline-none">
                {CATEGORIES.map(c => <option key={c}>{c}</option>)}
              </select>
              <input placeholder="Description (optional)" value={form.description}
                onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-[var(--color-border)] text-sm focus:outline-none" />
              <input type="date" value={form.date}
                onChange={e => setForm(f => ({ ...f, date: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-[var(--color-border)] text-sm focus:outline-none" />
            </div>
            <div className="flex gap-3">
              <button onClick={() => setShowAdd(false)} className="flex-1 py-2.5 rounded-xl border border-[var(--color-border)] text-sm font-medium text-[var(--color-text-secondary)]">Cancel</button>
              <button onClick={submit} className="flex-1 py-2.5 rounded-xl bg-[var(--color-primary)] text-white text-sm font-medium">Add</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
