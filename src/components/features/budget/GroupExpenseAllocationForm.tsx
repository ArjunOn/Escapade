"use client";

import { useRef, useState, type FormEvent } from "react";
import { LedgerAmount } from "./LedgerAmount";
import { splitExpenseEqually } from "@/lib/expense-split";

type Group = { id: string; name: string; role: string; invitation?: object };
export type ExpenseGroupsPage = { groups: Group[]; nextCursor: string | null };
const groupEndpoint = "/api/v1/planning-groups";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export async function loadExpenseGroups(subject: string, after?: string, signal?: AbortSignal): Promise<ExpenseGroupsPage | null> {
  const response = await fetch(groupEndpoint + (after ? "?after=" + encodeURIComponent(after) : ""), {
    headers: { "X-Escapade-Subject": subject }, cache: "no-store", signal,
  });
  if (!response.ok) return null;
  const page: ExpenseGroupsPage = await response.json();
  return { ...page, groups: page.groups.filter(group => !group.invitation && group.role !== "VIEWER") };
}

export function GroupExpenseAllocationForm({ expenseId, amountMinor, currency, subject, initial }: {
  expenseId: string; amountMinor: string; currency: string; subject: string; initial: ExpenseGroupsPage;
}) {
  const [page, setPage] = useState(initial);
  const [groupId, setGroupId] = useState("");
  const [codes, setCodes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const operation = useRef<{ draft: string; id: string }>(null);
  const [saved, setSaved] = useState(false);
  const participants = [subject, ...codes.toLowerCase().split(/[\s,]+/).filter(Boolean)];
  const valid = participants.every(code => uuid.test(code)) && new Set(participants).size === participants.length;
  const split = valid ? splitExpenseEqually(amountMinor, participants.length) : null;

  async function moreGroups() {
    if (!page.nextCursor) return;
    setBusy(true);
    setError("");
    try {
      const next = await loadExpenseGroups(subject, page.nextCursor);
      if (!next) throw new Error();
      setPage({ groups: [...page.groups, ...next.groups], nextCursor: next.nextCursor });
    } catch {
      setError("Could not load more private groups.");
    } finally {
      setBusy(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !groupId || !split || saved) return;
    const draft = JSON.stringify([groupId, [...participants].sort()]);
    if (operation.current?.draft !== draft) operation.current = { draft, id: crypto.randomUUID() };
    setBusy(true);
    setError("");
    try {
      const response = await fetch(groupEndpoint + "/expenses", {
        method: "POST", headers: { "Content-Type": "application/json", "X-Escapade-Subject": subject },
        body: JSON.stringify({ groupId, expenseId, operationId: operation.current.id, participantSubjects: participants, confirmed: true }),
      });
      if (!response.ok) {
        setError(response.status === 409 ? "This expense already has a different split in that group."
          : "Could not save the split. Check that the selected accounts are active members.");
        return;
      }
      setSaved(true);
    } catch {
      setError("Could not confirm the split. Retry with the same group and participants.");
    } finally {
      setBusy(false);
    }
  }

  return <form aria-label="Save group expense split" onSubmit={save} className="space-y-2">
    <fieldset disabled={busy || saved} className="space-y-2">
      <label className="block">Private group
        <select className="block rounded border px-2 py-1" required value={groupId} onChange={event => setGroupId(event.target.value)}>
          <option value="">Choose a group</option>
          {page.groups.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}
        </select>
      </label>
      {page.nextCursor && <button className="btn-secondary" type="button" onClick={() => void moreGroups()}>Load more private groups</button>}
      <label className="block">Other participants’ invitation codes
        <textarea className="block w-full rounded border px-2 py-1" value={codes} required rows={2} maxLength={4000}
          onChange={event => setCodes(event.target.value)} />
      </label>
      <p>Separate codes with commas or spaces. Your share is included automatically.</p>
      {split && <p role="status">
        {split.baseCount} {split.baseCount === 1 ? "share" : "shares"} at <LedgerAmount amountMinor={split.baseMinor} currency={currency} />
        {split.extraCount > 0 && <> and {split.extraCount} {split.extraCount === 1 ? "share" : "shares"} at <LedgerAmount amountMinor={split.extraMinor} currency={currency} /></>}
      </p>}
      <p>Saving records the shares without moving money.</p>
      <button type="submit" className="btn-primary" disabled={!groupId || !split}>Confirm and save split</button>
    </fieldset>
    {error && <p role="alert">{error}</p>}
    {saved && <p role="status">Group expense split saved.</p>}
  </form>;
}
