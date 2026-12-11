"use client";

import { useEffect, useState } from "react";

type Draft = { id: string; title: string; description: string; referralUrl: string | null; revision: number };
type Page = { drafts: Draft[]; nextCursor: string | null };
const endpoint = "/api/v1/operations/merchant-listing-reviews";

export function MerchantListingReviewQueue({ subject }: { subject: string }) {
  const [page, setPage] = useState<Page | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [choice, setChoice] = useState<{ id: string; revision: number; decision: "APPROVED" | "DECLINED" } | null>(null);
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
    }).catch(() => { if (!controller.signal.aborted) setError("Could not load merchant listings."); });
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
      setMessage(response.ok ? (choice.decision === "APPROVED" ? "Listing revision approved." : "Listing revision declined.")
        : "The listing changed. The queue was refreshed.");
    } catch { setError("Could not verify the decision. Retry or refresh the queue."); }
    finally { setBusy(false); }
  }

  return <section className="mx-auto max-w-2xl space-y-4 px-4 py-6" aria-labelledby="merchant-listing-review-heading">
    <h1 id="merchant-listing-review-heading" className="text-2xl font-semibold">Merchant listing review</h1>
    <button type="button" className="btn-secondary" disabled={busy} onClick={() => { setMessage(""); load(null); }}>Refresh listings</button>
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
    {!page && !error && <p role="status">Loading listings…</p>}
    {page && !page.drafts.length && <p>No pending merchant listings.</p>}
    {page && page.drafts.length > 0 && <ul className="divide-y divide-[var(--color-border)]">
      {page.drafts.map(draft => <li key={draft.id} className="space-y-2 py-3">
        <p className="font-semibold">{draft.title}</p>
        <p className="whitespace-pre-wrap break-words">{draft.description}</p>
        {draft.referralUrl && <p className="break-all">{draft.referralUrl}</p>}
        {choice?.id === draft.id ? <>
          <button type="button" className="btn-primary" disabled={busy} onClick={() => void review()}>
            {choice.decision === "APPROVED" ? "Confirm listing approval" : "Confirm listing decline"}
          </button>
          <button type="button" className="btn-secondary ml-2" disabled={busy} onClick={() => setChoice(null)}>Keep listing pending</button>
        </> : <div className="flex gap-2">
          <button type="button" className="btn-secondary" disabled={busy}
            onClick={() => setChoice({ id: draft.id, revision: draft.revision, decision: "APPROVED" })}>Approve listing</button>
          <button type="button" className="btn-secondary" disabled={busy}
            onClick={() => setChoice({ id: draft.id, revision: draft.revision, decision: "DECLINED" })}>Decline listing</button>
        </div>}
      </li>)}
    </ul>}
    {page?.nextCursor && <button type="button" className="btn-secondary" disabled={busy}
      onClick={() => { setMessage(""); load(page.nextCursor); }}>Next listings</button>}
  </section>;
}
