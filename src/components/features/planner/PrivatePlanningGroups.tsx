"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

import { PrivateGroupExpenseShares } from "./PrivateGroupExpenseShares";
import { PrivateGroupItinerary } from "./PrivateGroupItinerary";
import { PrivateGroupMessages } from "./PrivateGroupMessages";
import { groupReportCategories } from "@/lib/group-report-categories";

type Group = { id: string; name: string; role: "OWNER" | "VIEWER" | "EDITOR";
  suspended?: true;
  invitation?: { id: string; expiresAt: string } };
type GroupPage = { groups: Group[]; nextCursor: string | null; canCreate: boolean };
const endpoint = "/api/v1/planning-groups";

export function PrivatePlanningGroups({ subject, from, to }: { subject: string; from: string; to: string }) {
  const [page, setPage] = useState<GroupPage | null>(null);
  const [openItinerary, setOpenItinerary] = useState<string | null>(null);
  const [openMessages, setOpenMessages] = useState<string | null>(null);
  const [openShares, setOpenShares] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [confirmDeparture, setConfirmDeparture] = useState<string | null>(null);
  const [revocation, setRevocation] = useState<{ groupId: string; memberSubject: string } | null>(null);
  const [notice, setNotice] = useState("");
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

  async function modify(method: "POST" | "PUT" | "PATCH" | "DELETE", body: object, success = "") {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const headers = { "Content-Type": "application/json", "X-Escapade-Subject": subject };
      const result = await fetch(endpoint, { method, headers, body: JSON.stringify(body) });
      if (!result.ok) throw new Error();
      const refreshed = await fetch(endpoint, { headers, cache: "no-store" });
      if (!refreshed.ok) throw new Error();
      setPage(await refreshed.json());
      setConfirmDeparture(null);
      setRevocation(null);
      setNotice(success);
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
    setNotice("");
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

  async function reportGroup(event: FormEvent<HTMLFormElement>, groupId: string) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const category = new FormData(form).get("category");
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await fetch(endpoint + "/reports", {
        method: "POST", headers: { "Content-Type": "application/json", "X-Escapade-Subject": subject },
        body: JSON.stringify({ groupId, category }),
      });
      if (!result.ok) throw new Error();
      form.reset();
      setNotice("Group report submitted.");
    } catch {
      setError("Could not submit the group report. Try again.");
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
    {notice && <p role="status">{notice}</p>}
    {page.canCreate && <p className="text-sm">Your invitation code <code className="break-all select-all">{subject}</code></p>}
    {page.groups.length > 0 && <ul className="space-y-2">
      {page.groups.map(group => <li key={group.id} className="space-y-2 border-b border-[var(--color-border)] pb-2">
        <p>{group.name} · {group.role.toLowerCase()}{group.invitation && " invitation"}</p>
        {group.suspended && <p>Group sharing is paused.</p>}
        {!group.invitation && !group.suspended && <>
          <button type="button" className="btn-secondary" aria-expanded={openItinerary === group.id}
            onClick={() => setOpenItinerary(current => current === group.id ? null : group.id)}>
            {openItinerary === group.id ? "Hide itinerary" : "View itinerary"} for {group.name}
          </button>
          <button type="button" className="btn-secondary ml-2" aria-expanded={openShares === group.id}
            onClick={() => setOpenShares(current => current === group.id ? null : group.id)}>
            {openShares === group.id ? "Hide expense shares" : "View expense shares"} for {group.name}
          </button>
          {process.env.NEXT_PUBLIC_ESCAPADE_GROUP_MESSAGES_ENABLED === "true" && <>
            <button type="button" className="btn-secondary ml-2" aria-expanded={openMessages === group.id}
              onClick={() => setOpenMessages(current => current === group.id ? null : group.id)}>
              {openMessages === group.id ? "Hide messages" : "View messages"} for {group.name}
            </button>
            {openMessages === group.id && <PrivateGroupMessages groupId={group.id} subject={subject}
              canSend={group.role !== "VIEWER"} />}
          </>}
          {openShares === group.id && <PrivateGroupExpenseShares groupId={group.id} subject={subject} />}
          {openItinerary === group.id && <PrivateGroupItinerary key={from + to} groupId={group.id}
            role={group.role} subject={subject} from={from} to={to} />}
        </>}
        {!group.invitation && process.env.NEXT_PUBLIC_ESCAPADE_GROUP_REPORTS_ENABLED === "true" && <details>
            <summary>Report a concern about {group.name}</summary>
            <form className="space-y-2" onSubmit={event => void reportGroup(event, group.id)}>
              <label className="block text-sm">Reason
                <select name="category" required defaultValue="" className="ml-2 rounded border px-2 py-1">
                  <option value="">Choose a reason</option>
                  {Object.entries(groupReportCategories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <button type="submit" className="btn-secondary" disabled={busy}>Submit group report</button>
            </form>
        </details>}
        {group.role === "OWNER" && <details className="space-y-2">
          <summary>Manage {group.name} invitations</summary>
          <form className="space-y-2" onSubmit={event => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const memberSubject = String(form.get("memberSubject") ?? "").trim();
            if (busy || !memberSubject) return;
            if ((event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "revoke") {
              setRevocation({ groupId: group.id, memberSubject });
              return;
            }
            void modify("PUT", { groupId: group.id, memberSubject, role: form.get("role") }, "Invitation available to the selected account.");
          }}>
            <fieldset disabled={busy} className="flex flex-wrap items-end gap-2">
              <label>Member invitation code
                <input name="memberSubject" className="block rounded border px-2 py-1" required maxLength={36}
                  pattern="[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}" />
              </label>
              <label>Role
                <select name="role" className="block rounded border px-2 py-1">
                  <option value="VIEWER">Viewer</option>
                  <option value="EDITOR">Editor</option>
                </select>
              </label>
              <button type="submit" className="btn-secondary">Invite member</button>
              <button type="submit" value="revoke" className="btn-secondary">Revoke access</button>
            </fieldset>
          </form>
          {revocation?.groupId === group.id && <div className="space-y-2">
            <p>Revoke this account’s invitation or access and retract its shared activities, expense splits, and messages?</p>
            <button type="button" className="btn-secondary" disabled={busy}
              onClick={() => void modify("DELETE", { ...revocation, confirmed: true }, "Group access revoked.")}>Confirm revoke access</button>
            <button type="button" className="btn-secondary ml-2" disabled={busy} onClick={() => setRevocation(null)}>Cancel revocation</button>
          </div>}
        </details>}
        {group.invitation
          ? <button type="button" className="btn-secondary" disabled={busy || group.suspended}
            onClick={() => void modify("PATCH", { groupId: group.id, invitationId: group.invitation?.id })}>Accept invitation</button>
          : group.role !== "OWNER" && (confirmDeparture === group.id
            ? <div className="space-y-2">
              <p>Leaving removes your shared activities, expense splits, and messages from this group.</p>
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
        <input name="groupName" className="block rounded border px-2 py-1" value={name} required maxLength={80}
          disabled={busy} onChange={event => setName(event.target.value)} />
      </label>
      <button className="btn-primary" type="submit" disabled={busy || !name.trim()}>Create private group</button>
    </form>}
  </section>;
}
