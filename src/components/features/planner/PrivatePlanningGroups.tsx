"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

type Group = { id: string; name: string; role: "OWNER" | "VIEWER" | "EDITOR";
  invitation?: { id: string; expiresAt: string } };
type GroupPage = { groups: Group[]; nextCursor: string | null; canCreate: boolean };
const endpoint = "/api/v1/planning-groups";

export function PrivatePlanningGroups({ subject }: { subject: string }) {
  const [page, setPage] = useState<GroupPage | null>(null);
  const [name, setName] = useState("");
  const [confirmDeparture, setConfirmDeparture] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const draft = useRef<{ name: string; operationId: string }>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { headers: { "X-Escapade-Subject": subject }, signal: controller.signal, cache: "no-store" })
      .then(async response => {
        if (!response.ok) return;
        const result: GroupPage = await response.json();
        if (!controller.signal.aborted) setPage(result);
      }).catch(() => undefined);
    return () => controller.abort();
  }, [subject]);

  async function modify(method: "POST" | "PATCH" | "DELETE", body: object) {
    setBusy(true);
    setError("");
    try {
      const headers = { "Content-Type": "application/json", "X-Escapade-Subject": subject };
      const result = await fetch(endpoint, { method, headers, body: JSON.stringify(body) });
      if (!result.ok) throw new Error();
      const refreshed = await fetch(endpoint, { headers, cache: "no-store" });
      if (!refreshed.ok) throw new Error();
      setPage(await refreshed.json());
      setConfirmDeparture(null);
      if (method === "POST") {
        draft.current = null;
        setName("");
      }
    } catch {
      setError("Could not confirm the group change. Try again or reload to check the latest state.");
    } finally {
      setBusy(false);
    }
  }

  async function loadMore() {
    if (!page?.nextCursor) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(endpoint + "?after=" + encodeURIComponent(page.nextCursor), {
        headers: { "X-Escapade-Subject": subject }, cache: "no-store",
      });
      if (!response.ok) throw new Error();
      const next: GroupPage = await response.json();
      setPage({ ...next, groups: [...page.groups, ...next.groups] });
    } catch {
      setError("Could not load more groups.");
    } finally {
      setBusy(false);
    }
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = name.trim();
    if (!title || busy) return;
    if (draft.current?.name !== title) draft.current = { name: title, operationId: crypto.randomUUID() };
    void modify("POST", draft.current);
  }

  if (!page || (!page.canCreate && !page.groups.length)) return null;

  return <section className="card space-y-3 p-4" aria-label="Private planning groups">
    <h2 className="font-semibold">Private planning groups</h2>
    {error && <p role="alert">{error}</p>}
    {page.groups.length > 0 && <ul className="space-y-2">
      {page.groups.map(group => <li key={group.id} className="space-y-2 border-b border-[var(--color-border)] pb-2">
        <p>{group.name} · {group.role.toLowerCase()}{group.invitation && " invitation"}</p>
        {group.invitation
          ? <button type="button" className="btn-secondary" disabled={busy}
            onClick={() => void modify("PATCH", { groupId: group.id, invitationId: group.invitation?.id })}>Accept invitation</button>
          : group.role !== "OWNER" && (confirmDeparture === group.id
            ? <div className="space-y-2">
              <p>Leaving removes your shared activities and expense splits from this group.</p>
              <button type="button" className="btn-secondary" disabled={busy}
                onClick={() => void modify("DELETE", { groupId: group.id, confirmed: true })}>Confirm leave group</button>
              <button type="button" className="btn-secondary ml-2" disabled={busy}
                onClick={() => setConfirmDeparture(null)}>Stay in group</button>
            </div>
            : <button type="button" className="btn-secondary" disabled={busy}
              onClick={() => setConfirmDeparture(group.id)}>Leave group</button>)}
      </li>)}
    </ul>}
    {page.nextCursor && <button type="button" className="btn-secondary" disabled={busy}
      onClick={() => void loadMore()}>Load more groups</button>}
    {page.canCreate && <form onSubmit={create} className="flex flex-wrap items-end gap-2">
      <label>Group name
        <input className="block rounded border px-2 py-1" value={name} required maxLength={80}
          disabled={busy} onChange={event => setName(event.target.value)} />
      </label>
      <button className="btn-primary" type="submit" disabled={busy || !name.trim()}>Create private group</button>
    </form>}
  </section>;
}
