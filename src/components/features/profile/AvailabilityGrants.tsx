"use client";

import { useState } from "react";

type Grant = {
  id: string; consumerId: string; startsAt: string; endsAt: string; expiresAt: string; revokedAt: string | null;
};
type GrantPage = { grants: Grant[]; next: string | null };
const endpoint = "/api/v1/account/availability-grants";
const displayTime = (value: string) => new Date(value).toLocaleString();

export function AvailabilityGrants({ subject }: { subject: string }) {
  const [page, setPage] = useState<GrantPage | null>(null);
  const [access, setAccess] = useState<{ id: string; timestamps: string[] } | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(query: URLSearchParams, action: (response: Response) => Promise<void>, method = "GET") {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(endpoint + "?" + query, {
        method, cache: "no-store", headers: { "X-Escapade-Subject": subject },
      });
      if (!response.ok) throw new Error("Grant unavailable");
      await action(response);
    } catch {
      setError("Could not update availability sharing. Try again when connected.");
    } finally {
      setBusy(false);
    }
  }

  function load() {
    const query = new URLSearchParams();
    if (page?.next) query.set("after", page.next);
    void run(query, async response => {
      const result: GrantPage = await response.json();
      setPage(previous => ({ grants: [...(previous?.grants ?? []), ...result.grants], next: result.next }));
    });
  }

  function history(id: string) {
    void run(new URLSearchParams({ id }), async response => {
      const result: { access: { accessedAt: string[] } } = await response.json();
      setAccess({ id, timestamps: result.access.accessedAt });
    });
  }

  function revoke(id: string) {
    void run(new URLSearchParams({ id }), async () => {
      setPage(previous => previous && ({ ...previous, grants: previous.grants.map(grant =>
        grant.id === id ? { ...grant, revokedAt: new Date().toISOString() } : grant) }));
      setConfirmId(null);
    }, "DELETE");
  }

  return <section className="card space-y-3 p-4" aria-label="Availability sharing">
    <h2 className="text-sm font-semibold">Availability sharing</h2>
    {!page && <button type="button" className="btn-secondary" disabled={busy} onClick={load}>View sharing grants</button>}
    {page?.grants.length === 0 && <p role="status">No availability sharing grants.</p>}
    {page?.grants.length ? <ul className="space-y-3">{page.grants.map(grant => {
      const expired = Date.parse(grant.expiresAt) <= Date.now();
      return <li key={grant.id} className="space-y-2 rounded-lg border p-3">
        <h3 className="font-medium">{grant.consumerId}</h3>
        <p>{displayTime(grant.startsAt)} – {displayTime(grant.endsAt)}</p>
        <p>{grant.revokedAt ? "Access revoked" : expired ? "Access expired" : `Expires ${displayTime(grant.expiresAt)}`}</p>
        <button type="button" className="btn-secondary" disabled={busy} onClick={() => history(grant.id)}>View access history</button>
        {access?.id === grant.id && (access.timestamps.length
          ? <ul aria-label="Recent access times">{access.timestamps.map((value, index) =>
            <li key={value + index}>{displayTime(value)}</li>)}</ul>
          : <p role="status">No recorded access.</p>)}
        {!grant.revokedAt && !expired && (confirmId === grant.id ? <>
          <p>Revoke future access to your availability for this grant?</p>
          <button type="button" className="btn-secondary" disabled={busy}
            onClick={() => revoke(grant.id)}>Confirm revoke access</button>
          <button type="button" className="btn-secondary" disabled={busy} onClick={() => setConfirmId(null)}>Keep access</button>
        </> : <button type="button" className="btn-secondary" disabled={busy}
          onClick={() => setConfirmId(grant.id)}>Revoke availability access</button>)}
      </li>;
    })}</ul> : null}
    {page?.next && <button type="button" className="btn-secondary" disabled={busy} onClick={load}>Load more sharing grants</button>}
    {busy && <p role="status">Updating availability sharing…</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
