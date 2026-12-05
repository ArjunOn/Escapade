"use client";

import { useEffect, useState } from "react";
import { groupReportCategories } from "@/lib/group-report-categories";

type Report = { id: string; groupId: string | null; category: keyof typeof groupReportCategories; createdAt: string };
type QueuePage = { reports: Report[]; nextCursor: string | null };
const endpoint = "/api/v1/operations/group-reports";

export function GroupReportQueue({ subject }: { subject: string }) {
  const [page, setPage] = useState<QueuePage | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const query = cursor ? "?after=" + encodeURIComponent(cursor) : "";
    fetch(endpoint + query, {
      headers: { "X-Escapade-Subject": subject }, cache: "no-store", signal: controller.signal,
    }).then(async response => {
      if (!response.ok) throw new Error();
      const pending: QueuePage = await response.json();
      if (!controller.signal.aborted) setPage(pending);
    }).catch(() => { if (!controller.signal.aborted) setError("Could not load the report queue."); });
    return () => controller.abort();
  }, [subject, cursor, refresh]);

  function load(next: string | null) {
    setPage(null);
    setError("");
    setSelected(null);
    setCursor(next);
    setRefresh(value => value + 1);
  }

  async function acknowledge(id: string) {
    if (busy) return;
    setBusy(true); setMessage(""); setError("");
    try {
      const response = await fetch(endpoint, {
        method: "PATCH", headers: { "Content-Type": "application/json", "X-Escapade-Subject": subject },
        body: JSON.stringify({ id, confirmed: true }),
      });
      if (!response.ok && response.status !== 409) throw new Error();
      load(cursor);
      setMessage(response.status === 409 ? "Another operator already acknowledged this report." : "Report acknowledged.");
    } catch {
      setError("Could not acknowledge the report. Try again or refresh the queue.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="mx-auto max-w-3xl space-y-4 px-4 py-6" aria-labelledby="group-report-heading">
    <h1 id="group-report-heading" className="text-2xl font-semibold">Group report review</h1>
    <button className="btn-secondary" type="button" disabled={busy} onClick={() => load(null)}>Refresh queue</button>
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
    {!page && !error && <p role="status">Loading reports…</p>}
    {page && !page.reports.length && <p>No pending reports on this page.</p>}
    {page && page.reports.length > 0 && <ul className="divide-y divide-[var(--color-border)]">
      {page.reports.map(report => <li key={report.id} className="space-y-2 py-3">
        <p className="font-medium">{groupReportCategories[report.category]}</p>
        <p className="text-sm">Group {report.groupId ?? "deleted"} · <time dateTime={report.createdAt}>{report.createdAt}</time></p>
        {selected === report.id ? <div className="space-y-2">
          <p>Acknowledging records your review and removes this report from the queue.</p>
          <button className="btn-primary" type="button" disabled={busy} onClick={() => void acknowledge(report.id)}>Confirm acknowledgment</button>
          <button className="btn-secondary ml-2" type="button" disabled={busy} onClick={() => setSelected(null)}>Cancel</button>
        </div> : <button className="btn-secondary" type="button" disabled={busy} onClick={() => setSelected(report.id)}>Acknowledge report</button>}
      </li>)}
    </ul>}
    {page?.nextCursor && <button className="btn-secondary" type="button" disabled={busy}
      onClick={() => load(page.nextCursor)}>Next page</button>}
  </section>;
}
