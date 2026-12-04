"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";

export function SlotReflection({ id, subject, offline, completed, onSaved, onClose }: {
  id: string;
  subject: string;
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
  const [error, setError] = useState("");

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

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || saving || offline) return;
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
      <textarea value={text} maxLength={3000} rows={3} disabled={saving} onChange={event => setText(event.target.value)}
        className="block w-full rounded border border-[var(--color-border)] p-2" />
    </label>}
    <div className="flex gap-2">
      {offline && ready && <p role="status">Reconnect to save. Your draft stays in this open editor.</p>}
      <button type="submit" disabled={!ready || saving || offline} className="btn-primary">
        {saving ? "Saving…" : completed ? "Save reflection" : "Mark complete"}
      </button>
      <button type="button" disabled={saving} className="btn-secondary" onClick={onClose}>Close</button>
    </div>
  </form>;
}
