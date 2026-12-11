"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LedgerAmount } from "./LedgerAmount";

type Budget = { id: string; currency: string; endsAt: string; limitMinor: string; remainingMinor: string };
type Result = { budgets: Budget[]; hasMore: boolean };

export function DashboardSyncedBudgets({ subject }: { subject: string }) {
  const [result, setResult] = useState<Result | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/v1/budgets/active", {
      cache: "no-store", signal: controller.signal, headers: { "X-Escapade-Subject": subject },
    }).then(async response => {
      if (!response.ok) throw new Error("Synced budgets unavailable");
      const data: Result = await response.json();
      if (!controller.signal.aborted) setResult(data);
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [subject, attempt]);

  return <section className="card space-y-2 p-4" aria-label="Active synced budgets">
    <div className="flex flex-wrap justify-between gap-2">
      <h3 className="text-sm font-semibold">Active synced budgets</h3>
      <Link className="text-sm underline" href="/budget">Open budgets</Link>
    </div>
    {failed ? <>
      <p role="alert">Could not load synced budgets.</p>
      <button type="button" className="btn-secondary" onClick={() => { setFailed(false); setAttempt(value => value + 1); }}>
        Retry synced budgets
      </button>
    </> : !result ? <p role="status">Loading synced budgets...</p> :
      result.budgets.length === 0 ? <p>No active synced budgets.</p> :
        <ul className="space-y-2">
          {result.budgets.map(budget => <li className="text-sm" key={budget.id}>
            <p>{budget.currency} ends <time dateTime={budget.endsAt}>{budget.endsAt.slice(0, 10)} UTC</time></p>
            <p><LedgerAmount amountMinor={budget.remainingMinor} currency={budget.currency} /> remaining of{" "}
              <LedgerAmount amountMinor={budget.limitMinor} currency={budget.currency} /></p>
          </li>)}
        </ul>}
    {result?.hasMore && <p>Showing the first five budgets by end date.</p>}
  </section>;
}
