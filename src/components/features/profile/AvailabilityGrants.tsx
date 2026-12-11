"use client";

import { useState, type FormEvent } from "react";

type Grant = {
  id: string; consumerId: string; startsAt: string; endsAt: string; expiresAt: string; revokedAt: string | null;
};
type GrantPage = { grants: Grant[]; next: string | null };
type Consent = { consumerId: string; from: string; to: string; expiresAt: string };
const endpoint = "/api/v1/account/availability-grants";
const displayTime = (value: string) => new Date(value).toLocaleString();

export function AvailabilityGrants({ subject }: { subject: string }) {
  const [page, setPage] = useState<GrantPage | null>(null);
  const [access, setAccess] = useState<{ id: string; timestamps: string[]; next?: string } | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [consumers, setConsumers] = useState<string[] | null>(null);
  const [consent, setConsent] = useState<Consent | null>(null);
  const [notice, setNotice] = useState("");

  async function run(query: URLSearchParams, action: (response: Response) => Promise<void>, method = "GET", payload?: object) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(endpoint + "?" + query, {
        method, cache: "no-store", headers: {
          "X-Escapade-Subject": subject, ...(payload && { "Content-Type": "application/json" }),
        },
        ...(payload && { body: JSON.stringify(payload) }),
      });
      if (!response.ok) throw new Error("Grant unavailable");
      await action(response);
    } catch {
      setError(method === "DELETE"
        ? "Could not confirm revocation. Choose Confirm revoke access again to retry."
        : "Could not update availability sharing. Try again when connected.");
    } finally {
      setBusy(false);
    }
  }

  function load() {
    const query = new URLSearchParams();
    if (page?.next) query.set("after", page.next);
    void run(query, async response => {
      const result: GrantPage = await response.json();
      setPage(previous => ({ grants: [...(previous?.grants ?? []),
        ...result.grants.filter(grant => !previous?.grants.some(item => item.id === grant.id))], next: result.next }));
    });
  }

  function history(id: string, after?: string) {
    const query = new URLSearchParams({ id });
    if (after) query.set("accessAfter", after);
    void run(query, async response => {
      const result: { access: { accessedAt: string[]; next?: string } } = await response.json();
      setAccess(previous => ({
        id, timestamps: [...(after && previous?.id === id ? previous.timestamps : []), ...result.access.accessedAt],
        next: result.access.next,
      }));
    });
  }

  function revoke(id: string) {
    void run(new URLSearchParams({ id }), async () => {
      setPage(previous => previous && ({ ...previous, grants: previous.grants.map(grant =>
        grant.id === id ? { ...grant, revokedAt: new Date().toISOString() } : grant) }));
      setConfirmId(null);
    }, "DELETE");
  }

  function loadConsumers() {
    setNotice("");
    void run(new URLSearchParams({ options: "1" }), async response => {
      const result: { consumers: string[] } = await response.json();
      setConsumers(result.consumers);
    });
  }

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const dates = ["from", "to", "expiresAt"].map(name => new Date(String(form.get(name)) + ":00.000Z"));
    const [from, to, expiresAt] = dates;
    const max = 7 * 86_400_000;
    const now = Date.now();
    if (!dates.every(value => Number.isFinite(+value)) ||
        !(from < to && +to - +from <= max && +expiresAt > now && +expiresAt - now <= max)) {
      setError("Enter an ordered UTC window of up to seven days and an expiry within the next seven days.");
      return;
    }
    setError("");
    setConsent({ consumerId: String(form.get("consumer")), from: from.toISOString(), to: to.toISOString(),
      expiresAt: expiresAt.toISOString() });
  }

  function issue() {
    if (!consent) return;
    void run(new URLSearchParams(), async response => {
      const { grant }: { grant: { id: string } } = await response.json();
      setPage(previous => {
        if (!previous || previous.grants.some(item => item.id === grant.id)) return previous;
        const { consumerId, from, to, expiresAt } = consent;
        return { ...previous,
          grants: [{ id: grant.id, consumerId, startsAt: from, endsAt: to, expiresAt, revokedAt: null }, ...previous.grants] };
      });
      setConsent(null);
      setConsumers(null);
      setNotice("Availability grant saved.");
    }, "POST", { ...consent, confirmed: true });
  }

  return <section className="card space-y-3 p-4" aria-label="Availability sharing">
    <h2 className="text-sm font-semibold">Availability sharing</h2>
    {!consumers && <button type="button" className="btn-secondary" disabled={busy}
      onClick={loadConsumers}>Set up availability sharing</button>}
    {consumers?.length === 0 && <p role="status">No sharing consumers are configured.</p>}
    {consumers && consumers.length > 0 && <form className="space-y-2" onSubmit={review}>
      <fieldset className="grid gap-2 sm:grid-cols-2" disabled={busy || consent !== null}>
        <label>Consumer<select name="consumer" required className="block w-full rounded border px-2" defaultValue="">
          <option value="" disabled>Choose a consumer</option>
          {consumers.map(consumer => <option key={consumer}>{consumer}</option>)}
        </select></label>
        <label>Sharing starts (UTC)<input name="from" type="datetime-local" required className="block w-full rounded border px-2" /></label>
        <label>Sharing ends (UTC)<input name="to" type="datetime-local" required className="block w-full rounded border px-2" /></label>
        <label>Access expires (UTC)<input name="expiresAt" type="datetime-local" required className="block w-full rounded border px-2" /></label>
      </fieldset>
      {consent ? <>
        <p>Allow {consent.consumerId} to read busy intervals from {consent.from} to {consent.to} until {consent.expiresAt}?</p>
        <button type="button" className="btn-secondary" disabled={busy} onClick={issue}>Confirm sharing grant</button>
        <button type="button" className="btn-secondary" disabled={busy} onClick={() => setConsent(null)}>Edit sharing details</button>
      </> : <button type="submit" className="btn-secondary" disabled={busy}>Review sharing grant</button>}
    </form>}
    {!page && <button type="button" className="btn-secondary" disabled={busy} onClick={load}>View sharing grants</button>}
    {page?.grants.length === 0 && <p role="status">No availability sharing grants.</p>}
    {page?.grants.length ? <ul className="space-y-3">{page.grants.map(grant => {
      const expired = Date.parse(grant.expiresAt) <= Date.now();
      return <li key={grant.id} className="space-y-2 rounded-lg border p-3">
        <h3 className="font-medium">{grant.consumerId}</h3>
        <p>{displayTime(grant.startsAt)} – {displayTime(grant.endsAt)}</p>
        <p>{grant.revokedAt ? "Access revoked" : expired ? "Access expired" : `Expires ${displayTime(grant.expiresAt)}`}</p>
        {!grant.revokedAt && !expired && <label className="block text-sm">Grant ID for {grant.consumerId}
          <input className="block w-full rounded border px-2 font-mono" readOnly value={grant.id}
            onFocus={event => event.currentTarget.select()} />
        </label>}
        <button type="button" className="btn-secondary" disabled={busy} onClick={() => history(grant.id)}>View access history</button>
        {access?.id === grant.id && (access.timestamps.length
          ? <ul aria-label="Recent access times">{access.timestamps.map((value, index) =>
            <li key={value + index}>{displayTime(value)}</li>)}</ul>
          : <p role="status">No recorded access.</p>)}
        {access?.id === grant.id && access.next && <button type="button" className="btn-secondary" disabled={busy}
          onClick={() => history(grant.id, access.next)}>Load older access times</button>}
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
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
