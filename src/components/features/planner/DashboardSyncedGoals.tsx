"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useBrowserLocales } from "@/lib/browser-locales";

type Goal = { id: string; title: string; currentValue: number; targetValue: number; unit: string; status: string };

export function DashboardSyncedGoals({ subject }: { subject: string }) {
  const locales = useBrowserLocales();
  const number = new Intl.NumberFormat(locales ? locales.split(",") : "en-US", { maximumSignificantDigits: 21 });
  const [goals, setGoals] = useState<Goal[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/goals?view=dashboard", {
      signal: controller.signal, cache: "no-store", headers: { "X-Escapade-Subject": subject },
    }).then(async response => {
      if (!response.ok) throw new Error("Synced goals unavailable");
      const data: { goals: Goal[] } = await response.json();
      if (!controller.signal.aborted) setGoals(data.goals);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [subject, attempt]);

  return <section className="card space-y-2 p-4" aria-label="Recent synced goals">
    <div className="flex flex-wrap justify-between gap-2">
      <h3 className="text-sm font-semibold">Recent synced goals</h3>
      <Link className="text-sm underline" href="/goals">Open goals</Link>
    </div>
    {failed ? <>
      <p role="alert">Could not load synced goals.</p>
      <button type="button" className="btn-secondary" onClick={() => { setFailed(false); setAttempt(value => value + 1); }}>
        Retry synced goals
      </button>
    </> : !goals ? <p role="status">Loading synced goals...</p> :
      goals.length === 0 ? <p>No synced goals yet.</p> :
        <ul className="space-y-2">
          {goals.map(goal => <li key={goal.id} className="text-sm">
            <p className="font-medium">{goal.title}</p>
            <p>{number.format(goal.currentValue)} / {number.format(goal.targetValue)} {goal.unit}
              {goal.status === "completed" && " · Completed"}</p>
          </li>)}
        </ul>}
  </section>;
}
