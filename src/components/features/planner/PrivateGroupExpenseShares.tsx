"use client";

import { useEffect, useState } from "react";
import { LedgerAmount } from "@/components/features/budget/LedgerAmount";

type SharePage = { shares: { id: string; currency: string; amountMinor: string; canWithdraw: boolean }[]; nextCursor: string | null };

export function PrivateGroupExpenseShares({ groupId, subject }: { groupId: string; subject: string }) {
  const [page, setPage] = useState<SharePage | null>(null);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const url = "/api/v1/planning-groups/expenses?groupId=" + encodeURIComponent(groupId);

  useEffect(() => {
    const controller = new AbortController();
    fetch(url, { signal: controller.signal, cache: "no-store", headers: { "X-Escapade-Subject": subject } })
      .then(async response => {
        if (!response.ok) throw new Error();
        const result: SharePage = await response.json();
        if (!controller.signal.aborted) setPage(result);
      }).catch(() => { if (!controller.signal.aborted) setError("Could not load your expense shares."); });
    return () => controller.abort();
  }, [subject, url]);

  async function loadMore() {
    if (!page?.nextCursor) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(url + "&after=" + encodeURIComponent(page.nextCursor), {
        cache: "no-store", headers: { "X-Escapade-Subject": subject },
      });
      if (!response.ok) throw new Error();
      const next: SharePage = await response.json();
      setPage({ shares: [...page.shares, ...next.shares], nextCursor: next.nextCursor });
    } catch {
      setError("Could not load more expense shares.");
    } finally {
      setBusy(false);
    }
  }

  async function withdraw(allocationId: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/v1/planning-groups/expenses", {
        method: "DELETE",
        headers: { "Content-Type": "application/json", "X-Escapade-Subject": subject },
        body: JSON.stringify({ groupId, allocationId, confirmed: true }),
      });
      if (!response.ok) throw new Error();
      setPage(previous => previous && { ...previous, shares: previous.shares.filter(share => share.id !== allocationId) });
      setConfirming(null);
      setNotice("Expense split withdrawn.");
    } catch {
      setError("Could not confirm withdrawal. Reopen the expense shares to check the latest state.");
    } finally {
      setBusy(false);
    }
  }

  return <section aria-label="Your group expense shares" className="space-y-2 border-t border-[var(--color-border)] pt-2">
    <h3 className="font-medium">Your expense shares</h3>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {!page && !error && <p role="status">Loading your shares…</p>}
    {page?.shares.length === 0 && <p>No expense shares on this page.</p>}
    {!!page?.shares.length && <ul className="space-y-1">{page.shares.map(share => <li key={share.id}>
      <span><LedgerAmount amountMinor={share.amountMinor} currency={share.currency} /></span>
      {share.canWithdraw && (confirming === share.id
        ? <div className="space-y-2">
          <p>Withdraw the split for everyone? The original expense stays in your budget.</p>
          <button type="button" className="btn-secondary" disabled={busy}
            onClick={() => void withdraw(share.id)}>Confirm withdraw split</button>
          <button type="button" className="btn-secondary ml-2" disabled={busy}
            onClick={() => setConfirming(null)}>Keep split</button>
        </div>
        : <button type="button" className="btn-secondary ml-2" disabled={busy}
          onClick={() => setConfirming(share.id)}>Withdraw split</button>)}
    </li>)}</ul>}
    {page?.nextCursor && <button type="button" className="btn-secondary" disabled={busy}
      onClick={() => void loadMore()}>Load more expense shares</button>}
  </section>;
}
