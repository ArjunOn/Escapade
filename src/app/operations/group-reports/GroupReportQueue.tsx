"use client";

import { useEffect, useState } from "react";
import { groupReportCategories } from "@/lib/group-report-categories";

type Report = { id: string; groupId: string | null; category: keyof typeof groupReportCategories; createdAt: string };
type QueuePage = { reports: Report[]; nextCursor: string | null };
const endpoint = "/api/v1/operations/group-reports";
const actions = {
  acknowledge: { label: "Acknowledge report", confirm: "Confirm acknowledgment", done: "Report acknowledged." },
  escalate: { label: "Escalate report", confirm: "Confirm escalation", done: "Report escalated." },
  resolve_escalation: { label: "Resolve escalation", confirm: "Confirm resolution", done: "Escalation resolved." },
} as const;
type ReviewAction = keyof typeof actions;

export function GroupReportQueue({ subject }: { subject: string }) {
  const [page, setPage] = useState<QueuePage | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [selected, setSelected] = useState<{ id: string; action: ReviewAction } | null>(null);
  const [escalated, setEscalated] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams();
    if (cursor) query.set("after", cursor);
    if (escalated) query.set("queue", "escalated");
    fetch(endpoint + "?" + query, {
      headers: { "X-Escapade-Subject": subject }, cache: "no-store", signal: controller.signal,
    }).then(async response => {
      if (!response.ok) throw new Error();
      const pending: QueuePage = await response.json();
      if (!controller.signal.aborted) setPage(pending);
    }).catch(() => { if (!controller.signal.aborted) setError("Could not load the report queue."); });
    return () => controller.abort();
  }, [subject, cursor, refresh, escalated]);

  function load(next: string | null) {
    setPage(null);
    setError("");
    setSelected(null);
    setCursor(next);
    setRefresh(value => value + 1);
  }

  async function review(id: string, action: ReviewAction) {
    if (busy) return;
    setBusy(true); setMessage(""); setError("");
    try {
      const response = await fetch(endpoint, {
        method: "PATCH", headers: { "Content-Type": "application/json", "X-Escapade-Subject": subject },
        body: JSON.stringify({ id, confirmed: true, ...(action !== "acknowledge" && { action }) }),
      });
      if (!response.ok && response.status !== 409) throw new Error();
      load(cursor);
      setMessage(response.status === 409 ? "This report changed. The queue has been refreshed." : actions[action].done);
    } catch {
      setError("Could not save the review. Try again or refresh the queue.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="mx-auto max-w-3xl space-y-4 px-4 py-6" aria-labelledby="group-report-heading">
    <h1 id="group-report-heading" className="text-2xl font-semibold">Group report review</h1>
    <div role="group" aria-label="Report queue" className="flex gap-2">
      {([false, true] as const).map(value => <button key={String(value)} className="btn-secondary" type="button"
        disabled={busy} aria-pressed={escalated === value} onClick={() => { setEscalated(value); setMessage(""); load(null); }}>
        {value ? "Escalated reports" : "Pending reports"}
      </button>)}
    </div>
    <button className="btn-secondary" type="button" disabled={busy} onClick={() => load(null)}>Refresh queue</button>
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
    {!page && !error && <p role="status">Loading reports…</p>}
    {page && !page.reports.length && <p>No {escalated ? "escalated" : "pending"} reports on this page.</p>}
    {page && page.reports.length > 0 && <ul className="divide-y divide-[var(--color-border)]">
      {page.reports.map(report => <li key={report.id} className="space-y-2 py-3">
        <p className="font-medium">{groupReportCategories[report.category]}</p>
        <p className="text-sm">Group {report.groupId ?? "deleted"} · <time dateTime={report.createdAt}>{report.createdAt}</time></p>
        {selected?.id === report.id ? <div className="space-y-2">
          <p>{selected.action === "escalate" ? "Move this report to the escalation queue for follow-up."
            : "Record your review and remove this report from the queue."}</p>
          <button className="btn-primary" type="button" disabled={busy} onClick={() => void review(report.id, selected.action)}>
            {actions[selected.action].confirm}
          </button>
          <button className="btn-secondary ml-2" type="button" disabled={busy} onClick={() => setSelected(null)}>Cancel</button>
        </div> : <div className="flex flex-wrap gap-2">
          {(escalated ? ["resolve_escalation"] as const : ["acknowledge", "escalate"] as const).map(action =>
            <button key={action} className="btn-secondary" type="button" disabled={busy} onClick={() => setSelected({ id: report.id, action })}>
              {actions[action].label}
            </button>)}
        </div>}
      </li>)}
    </ul>}
    {page?.nextCursor && <button className="btn-secondary" type="button" disabled={busy}
      onClick={() => load(page.nextCursor)}>Next page</button>}
  </section>;
}
