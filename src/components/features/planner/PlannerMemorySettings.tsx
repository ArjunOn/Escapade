"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";

const endpoint = "/api/v1/ai/memory";
type Memory = { allowed: boolean; items: { id: string; interest: string; expiresAt: string }[] };

export function PlannerMemorySettings({ subject }: { subject: string }) {
  const [memory, setMemory] = useState<Memory | null>(null);
  const [interest, setInterest] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmRevocation, setConfirmRevocation] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, {
      signal: controller.signal, cache: "no-store", headers: { "X-Escapade-Subject": subject },
    }).then(async response => {
      if (!response.ok) throw new Error("Memory unavailable");
      const data: Memory = await response.json();
      if (!controller.signal.aborted) setMemory(data);
    }).catch(() => {
      if (!controller.signal.aborted) setError("Could not load planner memory.");
    });
    return () => controller.abort();
  }, [subject]);

  async function update(method: "PUT" | "POST" | "DELETE", body?: { allowed: boolean } | { interest: string }, id?: string) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(id ? endpoint + "/" + encodeURIComponent(id) : endpoint, {
        method, headers: { "Content-Type": "application/json", "X-Escapade-Subject": subject },
        body: body && JSON.stringify(body),
      });
      if (!response.ok) {
        setError(method === "POST" && response.status === 409
          ? "Remove an interest before adding another." : "Could not update planner memory.");
        return;
      }
      const refreshed = await fetch(endpoint, {
        cache: "no-store", headers: { "X-Escapade-Subject": subject },
      });
      if (!refreshed.ok) throw new Error("Memory unavailable");
      setMemory(await refreshed.json());
      if (method === "POST") setInterest("");
      if (method === "PUT") setConfirmRevocation(false);
    } catch {
      setError("Could not confirm the update. Reload to check your saved settings.");
    } finally {
      setBusy(false);
    }
  }

  function addInterest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (interest.trim()) void update("POST", { interest });
  }

  return <details className="mb-3 rounded-lg border border-[var(--color-border)] px-3 py-2 text-sm">
    <summary className="cursor-pointer font-medium">Planner memory</summary>
    <p className="my-2">Save interests for ranking itinerary suggestions. Interests expire after 30 days.</p>
    {error && <p role="alert">{error}</p>}
    {memory && (confirmRevocation
      ? <div role="group" aria-label="Confirm turning off planner memory" className="my-2 space-y-2">
        <p>Turning off planner memory permanently deletes all saved interests.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary" disabled={busy}
            onClick={() => setConfirmRevocation(false)}>Keep planner memory on</button>
          <button type="button" className="btn-primary" disabled={busy}
            onClick={() => void update("PUT", { allowed: false })}>Confirm turn off and delete</button>
        </div>
      </div>
      : <button type="button" className="btn-secondary" disabled={busy}
        onClick={() => memory.allowed ? setConfirmRevocation(true) : void update("PUT", { allowed: true })}>
        {memory.allowed ? "Turn off and delete interests" : "Turn on planner memory"}
      </button>)}
    {memory?.allowed && !confirmRevocation && <>
      <ul className="my-2 max-h-28 overflow-y-auto">
        {memory.items.map(item => <li key={item.id} className="flex items-center justify-between gap-1">
          <span>{item.interest} · Expires {item.expiresAt.slice(0, 10)} UTC</span>
          <button type="button" aria-label={`Remove interest ${item.interest}`}
            className="btn-secondary" disabled={busy} onClick={() => void update("DELETE", undefined, item.id)}>Remove</button>
        </li>)}
      </ul>
      <form onSubmit={addInterest} className="flex flex-wrap items-end gap-2">
        <label>Interest
          <input className="block rounded border px-2 py-1" required maxLength={48} value={interest}
            disabled={busy} onChange={event => setInterest(event.target.value)} />
        </label>
        <button type="submit" className="btn-secondary" disabled={busy || !interest.trim()}>Remember interest</button>
      </form>
    </>}
  </details>;
}
