"use client";

import { useEffect, useState } from "react";
import { CatalogDateTime } from "@/components/features/events/CatalogDisplay";

type Activity = { id: string; title: string; startsAt: string; completedAt: string | null };
type Result = { activities: Activity[]; hasMore: boolean };

export function DashboardSyncedActivities({ subject, from, to }: { subject: string; from: string; to: string }) {
  const [result, setResult] = useState<Result | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const since = new Date(Math.max(Date.now(), Date.parse(from))).toISOString();
    async function load() {
      const activities: Activity[] = [];
      let after: string | null = null;
      if (since < to) {
        do {
          const query = new URLSearchParams({ from: since, to });
          if (after) query.set("after", after);
          const response = await fetch("/api/v1/planner/slots?" + query, {
            cache: "no-store", signal: controller.signal, headers: { "X-Escapade-Subject": subject },
          });
          if (!response.ok) throw new Error("Synced schedule unavailable");
          const page: { slots: Activity[]; nextCursor: string | null } = await response.json();
          activities.push(...page.slots.filter(activity => !activity.completedAt && activity.startsAt < to));
          after = page.nextCursor;
        } while (after && activities.length <= 5 && !controller.signal.aborted);
      }
      if (!controller.signal.aborted) setResult({ activities: activities.slice(0, 5), hasMore: activities.length > 5 });
    }
    load().catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [subject, from, to, attempt]);

  return <section className="card space-y-2 p-4" aria-label="Synced activities this week">
    <h3 className="text-sm font-semibold">Synced activities this week</h3>
    {failed ? <>
      <p role="alert">Could not load synced activities.</p>
      <button type="button" className="btn-secondary" onClick={() => { setFailed(false); setAttempt(value => value + 1); }}>
        Retry synced activities
      </button>
    </> : !result ? <p role="status">Loading synced activities...</p> :
      result.activities.length === 0 ? <p>No remaining synced activities this week.</p> :
        <ul className="space-y-2">
          {result.activities.map(activity => <li className="text-sm" key={activity.id}>
            <p className="font-medium">{activity.title}</p>
            <CatalogDateTime startsAt={activity.startsAt} />
          </li>)}
        </ul>}
    {result?.hasMore && <p>Showing the first five. Open the planner to see the rest.</p>}
  </section>;
}
