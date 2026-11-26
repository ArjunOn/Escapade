"use client";

import { useEffect, useState } from "react";

export function SyncedProgress() {
  const [summary, setSummary] = useState<{ scheduled: number; completed: number } | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/v1/planner/progress", { signal: controller.signal, cache: "no-store" }).then(async response => {
      if (!response.ok) throw new Error("Progress unavailable");
      const payload = await response.json();
      if (!controller.signal.aborted) setSummary(payload.summary);
    }).catch(() => { if (!controller.signal.aborted) setUnavailable(true); });
    return () => controller.abort();
  }, []);

  return <section className="card space-y-2 p-4" aria-label="Synced planner progress">
    <h2 className="text-sm font-semibold">Synced planner · Last 30 days</h2>
    {summary ? <p className="text-sm">{summary.completed} of {summary.scheduled} scheduled activities completed.</p>
      : <p role="status" className="text-sm">{unavailable ? "Could not load synced progress." : "Loading synced progress…"}</p>}
  </section>;
}
