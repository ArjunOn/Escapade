"use client";

import { useEffect, useEffectEvent, useState } from "react";
import type { FormEvent } from "react";

type ReflectionDraft = { reflection: string | null; previousReflection: string | null; revision: number };

export function SlotReflection({ id, subject, revision, offline, completed, onSaved, onClose }: {
  id: string;
  subject: string;
  revision: number;
  offline: boolean;
  completed: boolean;
  onSaved: (completedAt: string) => void;
  onClose: () => void;
}) {
  const path = "/api/v1/planner/slots/" + encodeURIComponent(id) + "/completion";
  const [text, setText] = useState("");
  const [previousReflection, setPreviousReflection] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [queued, setQueued] = useState<ReflectionDraft | null>(null);
  const [needsReplay, setNeedsReplay] = useState(false);
  const [error, setError] = useState("");
  const finishReplay = useEffectEvent(onSaved);

  useEffect(() => {
    const controller = new AbortController();
    fetch(path, { signal: controller.signal, cache: "no-store", headers: { "X-Escapade-Subject": subject } }).then(async response => {
      if (!response.ok) throw new Error("Reflection unavailable");
      const { completion }: { completion: { reflection: string | null } } = await response.json();
      if (controller.signal.aborted) return;
      setText(completion.reflection ?? "");
      setPreviousReflection(completion.reflection);
      setReady(true);
    }).catch(() => {
      if (!controller.signal.aborted) setError("Could not load this activity. Close and try again.");
    });
    return () => controller.abort();
  }, [path, subject]);

  useEffect(() => {
    if (!queued || offline) return;
    const controller = new AbortController();
    const { revision: expectedRevision, ...body } = queued;
    fetch(path, {
      method: "PUT", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]),
      headers: { "Content-Type": "application/json", "X-Escapade-Subject": subject,
        "X-Escapade-Planner-Replay": "1", "X-Escapade-Slot-Revision": String(expectedRevision) },
      body: JSON.stringify(body),
    }).then(async response => {
      if (response.ok) {
        const { completion }: { completion: { completedAt: string } } = await response.json();
        if (!controller.signal.aborted) finishReplay(completion.completedAt);
      } else {
        const failure = await response.json().catch(() => null);
        if (controller.signal.aborted) return;
        setQueued(null);
        setError(failure?.code === "sync_device_required" ? "Authorize this browser in Planner sync devices before retrying the queued save."
          : response.status === 409 ? "The schedule or reflection changed. Keep a copy of your draft before closing to reload."
            : "Could not sync the reflection. Your draft is still in this editor.");
      }
    }).catch(() => {
      if (controller.signal.aborted) return;
      setQueued(null);
      setError("Connection interrupted. Your draft is still in this editor.");
    });
    return () => controller.abort();
  }, [offline, path, queued, subject]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || saving || queued) return;
    if (offline || needsReplay) {
      setError("");
      setNeedsReplay(true);
      setQueued({ reflection: text || null, previousReflection, revision });
      return;
    }
    setSaving(true); setError("");
    try {
      const response = await fetch(path, {
        method: "PUT", headers: { "Content-Type": "application/json", "X-Escapade-Subject": subject },
        body: JSON.stringify({ reflection: text || null, previousReflection }),
      });
      if (!response.ok) {
        setError(response.status === 404 ? "This activity is unavailable or has not started."
          : response.status === 409 ? "The saved reflection changed. Keep a copy of your draft before closing to reload."
          : "Could not save. Try again.");
        return;
      }
      const { completion }: { completion: { completedAt: string } } = await response.json();
      onSaved(completion.completedAt);
    } catch { setError("Connection interrupted. Retry to save."); }
    finally { setSaving(false); }
  }

  return <form onSubmit={save} className="w-full space-y-2 rounded-lg border border-[var(--color-border)] p-3">
    {!ready && !error && <p role="status">Loading reflection…</p>}
    {error && <p role="alert" className="text-[var(--color-text-error)]">{error}</p>}
    {ready && <label className="block">Private reflection (optional)
      <textarea value={text} maxLength={3000} rows={3} disabled={saving || queued !== null} onChange={event => setText(event.target.value)}
        className="block w-full rounded border border-[var(--color-border)] p-2" />
    </label>}
    <div className="flex gap-2">
      {offline && ready && <p role="status">{queued ? "Reflection queued until you reconnect. Keep this editor open."
        : "You can queue a save while this editor stays open."}</p>}
      {queued && !offline && <p role="status">Syncing reflection…</p>}
      <button type="submit" disabled={!ready || saving || queued !== null} className="btn-primary">
        {saving ? "Saving…" : offline ? "Queue reflection save" : completed ? "Save reflection" : "Mark complete"}
      </button>
      {queued && offline && <button type="button" className="btn-secondary" onClick={() => {
        setQueued(null); setNeedsReplay(false);
      }}>Cancel queued save</button>}
      <button type="button" disabled={saving || Boolean(queued && !offline)} className="btn-secondary" onClick={onClose}>Close</button>
    </div>
  </form>;
}
