"use client";

import { useEffect, useState } from "react";
import { usdInputToMinor } from "@/lib/budget-display";
import { useAppStore } from "@/lib/store";

type Period = { id: string; currency: string; startsAt: string; endsAt: string };
const inputClass = "w-full rounded-lg border border-[var(--color-border)] px-3 py-2 text-sm";

export function PlannerBudgetPanel() {
  const activities = useAppStore(state => state.activities);
  const linkActivityBudget = useAppStore(state => state.linkActivityBudget);
  const [periods, setPeriods] = useState<Period[]>([]);
  const [activityId, setActivityId] = useState("");
  const [periodId, setPeriodId] = useState("");
  const [date, setDate] = useState("");
  const [category, setCategory] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [loadError, setLoadError] = useState("");
  const activity = activities.find(item => item.id === activityId);
  const link = activity?.budgetLink;

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const rows: Period[] = [];
      let cursor: string | null = null;
      do {
        const url: string = "/api/v1/budgets" + (cursor ? "?after=" + encodeURIComponent(cursor) : "");
        const response = await fetch(url, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error("Unable to load budgets");
        const page: { budgets: Period[]; nextCursor: string | null } = await response.json();
        rows.push(...page.budgets.filter(period => period.currency === "USD"));
        cursor = page.nextCursor;
      } while (cursor && !controller.signal.aborted);
      if (!controller.signal.aborted) setPeriods(rows);
    }
    load().catch(() => {
      if (!controller.signal.aborted) setLoadError("Could not load synced budgets.");
    });
    return () => controller.abort();
  }, []);

  async function save() {
    if (!activity || busy || link?.settled) return;
    const amountMinor = link?.amountMinor ?? usdInputToMinor(String(activity.cost));
    const selected = link?.periodId ?? periodId;
    const period = periods.find(item => item.id === selected);
    if (!period || amountMinor === null || amountMinor === "0") {
      setNotice("Choose a synced USD budget and an activity with a positive cost in dollars and cents.");
      return;
    }

    const current = link ?? { periodId: selected, amountMinor };
    const path = "/api/v1/budgets/" + encodeURIComponent(selected);
    const settling = current.commitmentId !== undefined;
    const occurredAt = current.settlementAt ?? (date ? date + "T00:00:00.000Z" : undefined);
    if (settling && (!occurredAt || occurredAt < period.startsAt || occurredAt >= period.endsAt)) {
      setNotice("Choose an expense date within the budget period (UTC).");
      return;
    }

    const settlementCategory = current.settlementAt ? current.settlementCategory ?? "" : category;
    const pending = settling ? { ...current, settlementAt: occurredAt, settlementCategory } : current;
    const account = useAppStore.getState().currentSubject;
    if (!account) {
      setNotice("Wait for your planner to finish loading, then try again.");
      return;
    }
    linkActivityBudget(activity.id, pending);
    setBusy(true);
    setNotice("");
    // Ignore a response if the local account changes while the request is running.
    try {
      const response = await fetch(path + (settling ? "/expenses" : "/commitments"), {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Escapade-Subject": account },
        body: JSON.stringify(settling
          ? { commitmentId: current.commitmentId, amountMinor, occurredAt, category: settlementCategory }
          : { operationId: activity.id, amountMinor }),
      });
      if (useAppStore.getState().currentSubject !== account) return;
      if (!response.ok) {
        setNotice(response.status === 409 ? "This amount conflicts with the saved ledger entry."
          : "Could not save to the ledger. Try again with the same details.");
        return;
      }
      if (settling) {
        linkActivityBudget(activity.id, { ...pending, settled: true });
        setNotice("Expense recorded in the synced budget.");
      } else {
        const { commitment }: { commitment: { id: string } } = await response.json();
        if (useAppStore.getState().currentSubject !== account) return;
        linkActivityBudget(activity.id, { ...pending, commitmentId: commitment.id });
        setNotice("Commitment recorded in the synced budget.");
      }
    } catch {
      setNotice("Connection interrupted. Retry to confirm the same ledger entry.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card space-y-3 p-4" aria-labelledby="planner-budget-heading">
      <h2 id="planner-budget-heading" className="text-sm font-semibold">Synced planning costs</h2>
      <p className="text-sm text-[var(--color-text-secondary)]">Link a browser activity to a synced USD budget. Record an expense after you pay.</p>
      {loadError && <p role="alert">{loadError}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-sm">
          <span>Activity</span>
          <select className={inputClass} value={activityId} disabled={busy} onChange={event => {
            setActivityId(event.target.value); setNotice(""); setDate(""); setCategory("");
          }}>
            <option value="">Choose an activity</option>
            {activities.map(item => <option key={item.id} value={item.id}>{item.date} · {item.title}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-sm">
          <span>USD budget</span>
          <select className={inputClass} value={link?.periodId ?? periodId} disabled={busy || Boolean(link)}
            onChange={event => setPeriodId(event.target.value)}>
            <option value="">Choose a budget</option>
            {periods.map(period => <option key={period.id} value={period.id}>
              {period.startsAt.slice(0, 10)} to {period.endsAt.slice(0, 10)} UTC
            </option>)}
          </select>
        </label>
        {link?.commitmentId && !link.settled && <label className="space-y-1 text-sm">
          <span>Expense date (UTC)</span>
          <input type="date" className={inputClass} value={link.settlementAt?.slice(0, 10) ?? date}
            disabled={busy || Boolean(link.settlementAt)} onChange={event => setDate(event.target.value)} />
        </label>}
        {link?.commitmentId && !link.settled && <label className="space-y-1 text-sm">
          <span>Settlement category (optional)</span>
          <input className={inputClass} maxLength={60} value={link.settlementAt ? link.settlementCategory ?? "" : category}
            disabled={busy || Boolean(link.settlementAt)} onChange={event => setCategory(event.target.value)} />
        </label>}
      </div>
      {link && <p className="text-sm"><LedgerAmount amountMinor={link.amountMinor} currency={"USD"} /> · {link.settled ? "Paid" : link.commitmentId ? "Committed" : "Pending confirmation"}</p>}
      <p role="status" className="text-sm">{notice}</p>
      <button type="button" className="btn-primary" disabled={busy || !activity || link?.settled || periods.length === 0} onClick={save}>
        {busy ? "Saving…" : link?.commitmentId ? "Record expense" : "Save commitment"}
      </button>
    </section>
  );
}

import { LedgerAmount } from "@/components/features/budget/LedgerAmount";
