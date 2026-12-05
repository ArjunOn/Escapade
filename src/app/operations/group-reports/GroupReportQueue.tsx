"use client";

import { useEffect, useState } from "react";
import { groupReportCategories } from "@/lib/group-report-categories";

type Report = { id: string; groupId: string | null; category: keyof typeof groupReportCategories; createdAt: string };
type PausedGroup = { id: string; suspendedAt: string };
type QueueItem = Report | PausedGroup;
type QueuePage = { items: QueueItem[]; nextCursor: string | null };
const endpoint = "/api/v1/operations/group-reports";
const actions = {
  acknowledge: { label: "Acknowledge report", confirm: "Confirm acknowledgment", done: "Report acknowledged." },
  escalate: { label: "Escalate report", confirm: "Confirm escalation", done: "Report escalated." },
  resolve_escalation: { label: "Resolve escalation", confirm: "Confirm resolution", done: "Escalation resolved." },
  suspend_group: { label: "Pause group sharing", confirm: "Confirm pause", done: "Group sharing paused." },
  resume_group: { label: "Resume group sharing", confirm: "Confirm resume", done: "Group sharing resumed." },
} as const;
type ReviewAction = keyof typeof actions;
const queues = { pending: "Pending reports", escalated: "Escalated reports", suspended: "Paused groups" } as const;
type Queue = keyof typeof queues;

export function GroupReportQueue({ subject }: { subject: string }) {
  const [page, setPage] = useState<QueuePage | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [selected, setSelected] = useState<{ id: string; action: ReviewAction; operationId: string } | null>(null);
  const [queue, setQueue] = useState<Queue>("pending");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams();
    if (cursor) query.set("after", cursor);
    if (queue !== "pending") query.set("queue", queue);
    fetch(endpoint + "?" + query, {
      headers: { "X-Escapade-Subject": subject }, cache: "no-store", signal: controller.signal,
    }).then(async response => {
      if (!response.ok) throw new Error();
      const result: { reports?: Report[]; groups?: PausedGroup[]; nextCursor: string | null } = await response.json();
      if (!controller.signal.aborted) setPage({ items: result.groups ?? result.reports ?? [], nextCursor: result.nextCursor });
    }).catch(() => { if (!controller.signal.aborted) setError("Could not load the report queue."); });
    return () => controller.abort();
  }, [subject, cursor, refresh, queue]);

  function load(next: string | null) {
    setPage(null);
    setError("");
    setSelected(null);
    setCursor(next);
    setRefresh(value => value + 1);
  }

  async function review(item: QueueItem) {
    if (busy || selected?.id !== item.id) return;
    const { action, operationId } = selected;
    const body = "suspendedAt" in item
      ? { action, groupId: item.id, expectedSuspendedAt: item.suspendedAt, operationId }
      : action === "suspend_group" ? { action, id: item.id, groupId: item.groupId, operationId }
        : { id: item.id, ...(action !== "acknowledge" && { action }) };
    setBusy(true); setMessage(""); setError("");
    try {
      const response = await fetch(endpoint, {
        method: "PATCH", headers: { "Content-Type": "application/json", "X-Escapade-Subject": subject },
        body: JSON.stringify({ ...body, confirmed: true }),
      });
      if (!response.ok && response.status !== 409) throw new Error();
      load(cursor);
      setMessage(response.status === 409 ? "The queue has changed and was refreshed." : actions[action].done);
    } catch {
      setError("Could not save the review. Try again or refresh the queue.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="mx-auto max-w-3xl space-y-4 px-4 py-6" aria-labelledby="group-report-heading">
    <h1 id="group-report-heading" className="text-2xl font-semibold">Group report review</h1>
    <div role="group" aria-label="Report queue" className="flex gap-2">
      {(Object.keys(queues) as Queue[]).map(value => <button key={value} className="btn-secondary" type="button"
        disabled={busy} aria-pressed={queue === value} onClick={() => { setQueue(value); setMessage(""); load(null); }}>
        {queues[value]}
      </button>)}
    </div>
    <button className="btn-secondary" type="button" disabled={busy} onClick={() => load(null)}>Refresh queue</button>
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
    {!page && !error && <p role="status">Loading reports…</p>}
    {page && !page.items.length && <p>No {queues[queue].toLowerCase()} on this page.</p>}
    {page && page.items.length > 0 && <ul className="divide-y divide-[var(--color-border)]">
      {page.items.map(item => <li key={item.id} className="space-y-2 py-3">
        {"suspendedAt" in item ? <p>Group {item.id} · Paused <time dateTime={item.suspendedAt}>{item.suspendedAt}</time></p> : <>
          <p className="font-medium">{groupReportCategories[item.category]}</p>
          <p className="text-sm">Group {item.groupId ?? "deleted"} · <time dateTime={item.createdAt}>{item.createdAt}</time></p>
        </>}
        {selected?.id === item.id ? <div className="space-y-2">
          {selected.action === "suspend_group" && <p>Members lose access to shared itineraries and expenses until sharing resumes.</p>}
          {selected.action === "resume_group" && <p>Eligible members regain access to shared itineraries and expenses.</p>}
          <button className="btn-primary" type="button" disabled={busy} onClick={() => void review(item)}>
            {actions[selected.action].confirm}
          </button>
          <button className="btn-secondary ml-2" type="button" disabled={busy} onClick={() => setSelected(null)}>Cancel</button>
        </div> : <div className="flex flex-wrap gap-2">
          {("suspendedAt" in item ? ["resume_group"] as const
            : queue === "escalated" ? item.groupId ? ["resolve_escalation", "suspend_group"] as const : ["resolve_escalation"] as const
              : ["acknowledge", "escalate"] as const).map(action =>
            <button key={action} className="btn-secondary" type="button" disabled={busy}
              onClick={() => setSelected({ id: item.id, action, operationId: crypto.randomUUID() })}>
              {actions[action].label}
            </button>)}
        </div>}
      </li>)}
    </ul>}
    {page?.nextCursor && <button className="btn-secondary" type="button" disabled={busy}
      onClick={() => load(page.nextCursor)}>Next page</button>}
  </section>;
}
