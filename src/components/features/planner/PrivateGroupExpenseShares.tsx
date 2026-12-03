"use client";

import { useEffect, useState } from "react";
import { LedgerAmount } from "@/components/features/budget/LedgerAmount";

type SharePage = { shares: { id: string; currency: string; amountMinor: string }[]; nextCursor: string | null };

export function PrivateGroupExpenseShares({ groupId, subject }: { groupId: string; subject: string }) {
  const [page, setPage] = useState<SharePage | null>(null);
  const [error, setError] = useState("");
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

  return <section aria-label="Your group expense shares" className="space-y-2 border-t border-[var(--color-border)] pt-2">
    <h3 className="font-medium">Your expense shares</h3>
    {error && <p role="alert">{error}</p>}
    {!page && !error && <p role="status">Loading your shares…</p>}
    {page?.shares.length === 0 && <p>No expense shares on this page.</p>}
    {!!page?.shares.length && <ul className="space-y-1">{page.shares.map(share => <li key={share.id}>
      <LedgerAmount amountMinor={share.amountMinor} currency={share.currency} />
    </li>)}</ul>}
    {page?.nextCursor && <button type="button" className="btn-secondary" disabled={busy}
      onClick={() => void loadMore()}>Load more expense shares</button>}
  </section>;
}
