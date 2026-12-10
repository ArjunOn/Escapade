"use client";

import { useEffect, useState } from "react";

type Application = { id: string; businessName: string; createdAt: string };
type Page = { applications: Application[]; nextCursor: string | null };
const endpoint = "/api/v1/operations/merchant-applications";

export function MerchantReviewQueue({ subject }: { subject: string }) {
  const [page, setPage] = useState<Page | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [choice, setChoice] = useState<{ id: string; status: "APPROVED" | "DECLINED" } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint + (cursor ? "?after=" + encodeURIComponent(cursor) : ""), {
      headers: { "X-Escapade-Subject": subject }, cache: "no-store", signal: controller.signal,
    }).then(async response => {
      if (!response.ok) throw new Error();
      const data: Page = await response.json();
      if (!controller.signal.aborted) setPage(data);
    }).catch(() => { if (!controller.signal.aborted) setError("Could not load merchant applications."); });
    return () => controller.abort();
  }, [subject, cursor, refresh]);

  function load(next: string | null) {
    setPage(null); setChoice(null); setError("");
    setCursor(next); setRefresh(value => value + 1);
  }

  async function review() {
    if (!choice || busy) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch(endpoint, { method: "PATCH",
        headers: { "X-Escapade-Subject": subject, "Content-Type": "application/json" },
        body: JSON.stringify({ ...choice, confirmed: true }),
      });
      if (!response.ok && response.status !== 409 && response.status !== 404) throw new Error();
      load(cursor);
      setMessage(response.ok ? (choice.status === "APPROVED" ? "Application approved." : "Application declined.")
        : "The application changed. The queue was refreshed.");
    } catch { setError("Could not verify the decision. Retry or refresh the queue."); }
    finally { setBusy(false); }
  }

  return <section className="mx-auto max-w-2xl space-y-4 px-4 py-6" aria-labelledby="merchant-review-heading">
    <h1 id="merchant-review-heading" className="text-2xl font-semibold">Merchant application review</h1>
    <button type="button" className="btn-secondary" disabled={busy} onClick={() => { setMessage(""); load(null); }}>Refresh applications</button>
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
    {!page && !error && <p role="status">Loading applications…</p>}
    {page && !page.applications.length && <p>No pending merchant applications.</p>}
    {page && page.applications.length > 0 && <ul className="divide-y divide-[var(--color-border)]">
      {page.applications.map(application => <li key={application.id} className="space-y-2 py-3">
        <p className="font-semibold">{application.businessName}</p>
        <p className="text-sm">Submitted <time dateTime={application.createdAt}>{application.createdAt.slice(0, 10)}</time></p>
        {choice?.id === application.id ? <>
          <button type="button" className="btn-primary" disabled={busy} onClick={() => void review()}>
            {choice.status === "APPROVED" ? "Confirm merchant approval" : "Confirm merchant decline"}
          </button>
          <button type="button" className="btn-secondary ml-2" disabled={busy} onClick={() => setChoice(null)}>Keep application pending</button>
        </> : <div className="flex gap-2">
          <button type="button" className="btn-secondary" disabled={busy}
            onClick={() => setChoice({ id: application.id, status: "APPROVED" })}>Approve application</button>
          <button type="button" className="btn-secondary" disabled={busy}
            onClick={() => setChoice({ id: application.id, status: "DECLINED" })}>Decline application</button>
        </div>}
      </li>)}
    </ul>}
    {page?.nextCursor && <button type="button" className="btn-secondary" disabled={busy}
      onClick={() => { setMessage(""); load(page.nextCursor); }}>Next applications</button>}
  </section>;
}
