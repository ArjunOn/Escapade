"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useBrowserLocales } from "@/lib/browser-locales";

type Message = { id: string; body: string; createdAt: string; mine: boolean };
type MessagePage = { messages: Message[]; nextCursor: string | null };
const endpoint = "/api/v1/planning-groups/messages";

export function PrivateGroupMessages({ groupId, subject, canSend }: {
  groupId: string; subject: string; canSend: boolean;
}) {
  const browserLocales = useBrowserLocales();
  const locales = browserLocales ? browserLocales.split(",") : ["en-US"];
  const [page, setPage] = useState<MessagePage | null>(null);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [withdrawal, setWithdrawal] = useState<string | null>(null);
  const draft = useRef<{ body: string; operationId: string }>(null);
  const headers = { "X-Escapade-Subject": subject };

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ groupId });
    fetch(endpoint + "?" + query, {
      headers: { "X-Escapade-Subject": subject }, cache: "no-store", signal: controller.signal,
    }).then(async response => {
      if (!response.ok) throw new Error();
      const result: MessagePage = await response.json();
      if (!controller.signal.aborted) setPage(result);
    }).catch(() => {
      if (!controller.signal.aborted) setError("Could not load group messages.");
    }).finally(() => {
      if (!controller.signal.aborted) setBusy(false);
    });
    return () => controller.abort();
  }, [groupId, subject]);

  async function load(before?: string) {
    const query = new URLSearchParams({ groupId });
    if (before) query.set("before", before);
    const response = await fetch(endpoint + "?" + query, { headers, cache: "no-store" });
    if ([401, 403, 404].includes(response.status)) setPage(null);
    if (!response.ok) throw new Error();
    const result: MessagePage = await response.json();
    setPage(current => {
      if (!before || !current) return result;
      const loaded = new Set(current.messages.map(message => message.id));
      return { ...result, messages: [...current.messages, ...result.messages.filter(message => !loaded.has(message.id))] };
    });
  }

  async function refresh(before?: string) {
    setBusy(true);
    setError("");
    try {
      await load(before);
    } catch {
      setError("Could not load group messages.");
    } finally {
      setBusy(false);
    }
  }

  async function modify(method: "POST" | "DELETE", payload: object) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(endpoint, {
        method, headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, groupId, confirmed: true }),
      });
      if ([401, 403, 404].includes(response.status)) setPage(null);
      if (!response.ok) throw new Error();
      if (method === "POST") {
        draft.current = null;
        setBody("");
      } else {
        setPage(current => current && {
          ...current, messages: current.messages.filter(message => message.id !== withdrawal),
        });
        setWithdrawal(null);
      }
      await load();
    } catch {
      setError("Could not confirm the latest group messages. Try again or refresh.");
    } finally {
      setBusy(false);
    }
  }

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = body.trim();
    if (busy || !canSend || !text) return;
    if (draft.current?.body !== text) draft.current = { body: text, operationId: crypto.randomUUID() };
    void modify("POST", draft.current);
  }

  return <section aria-label="Group messages" className="space-y-2">
    {error && <p role="alert">{error}</p>}
    <button type="button" className="btn-secondary" disabled={busy} onClick={() => void refresh()}>
      Refresh messages
    </button>
    {page && (page.messages.length ? <ul className="space-y-2">
      {page.messages.map(message => <li key={message.id} className="rounded border p-2">
        <p className="text-sm">{message.mine ? "You" : "Group member"} ·{" "}
          <time dateTime={message.createdAt}>{new Date(message.createdAt).toLocaleString(locales)}</time></p>
        <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{message.body}</p>
        {message.mine && (withdrawal === message.id ? <div>
          <button type="button" className="btn-secondary" disabled={busy}
            onClick={() => void modify("DELETE", { id: message.id })}>Confirm withdrawal</button>
          <button type="button" className="btn-secondary ml-2" disabled={busy}
            onClick={() => setWithdrawal(null)}>Keep message</button>
        </div> : <button type="button" className="btn-secondary" disabled={busy}
          onClick={() => setWithdrawal(message.id)}>Withdraw message</button>)}
      </li>)}
    </ul> : <p>No group messages yet.</p>)}
    {page?.nextCursor && <button type="button" className="btn-secondary" disabled={busy}
      onClick={() => void refresh(page.nextCursor ?? undefined)}>Load older messages</button>}
    {page && canSend && <form className="space-y-2" onSubmit={send}>
      <label className="block">Message
        <textarea className="block w-full rounded border p-2" maxLength={1000} required disabled={busy}
          value={body} onChange={event => setBody(event.target.value)} />
      </label>
      <button type="submit" className="btn-primary" disabled={busy || !body.trim()}>Send to group</button>
    </form>}
  </section>;
}
