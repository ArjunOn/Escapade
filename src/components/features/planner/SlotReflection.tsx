"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";

export function SlotReflection({ id, completed, onSaved, onClose }: {
  id: string;
  completed: boolean;
  onSaved: (completedAt: string) => void;
  onClose: () => void;
}) {
  const path = "/api/v1/planner/slots/" + encodeURIComponent(id) + "/completion";
  const [text, setText] = useState("");
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch(path, { signal: controller.signal, cache: "no-store" }).then(async response => {
      if (!response.ok) throw new Error("Reflection unavailable");
      const { completion }: { completion: { reflection: string | null } } = await response.json();
      if (controller.signal.aborted) return;
      setText(completion.reflection ?? "");
      setReady(true);
    }).catch(() => {
      if (!controller.signal.aborted) setError("Could not load this activity. Close and try again.");
    });
    return () => controller.abort();
  }, [path]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || saving) return;
    setSaving(true); setError("");
    try {
      const response = await fetch(path, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reflection: text || null }),
      });
      if (!response.ok) {
        setError(response.status === 404 ? "This activity is unavailable or has not started." : "Could not save. Try again.");
        return;
      }
      const { completion }: { completion: { completedAt: string } } = await response.json();
      onSaved(completion.completedAt);
    } catch { setError("Connection interrupted. Retry to save."); }
    finally { setSaving(false); }
  }

  return <form onSubmit={save} className="w-full space-y-2 rounded-lg border border-[var(--color-border)] p-3">
    {!ready && !error && <p role="status">Loading reflection…</p>}
    {error && <p role="alert" className="text-[var(--color-error)]">{error}</p>}
    {ready && <label className="block">Private reflection (optional)
      <textarea value={text} maxLength={3000} rows={3} disabled={saving} onChange={event => setText(event.target.value)}
        className="block w-full rounded border border-[var(--color-border)] p-2" />
    </label>}
    <div className="flex gap-2">
      <button type="submit" disabled={!ready || saving} className="btn-primary">
        {saving ? "Saving…" : completed ? "Save reflection" : "Mark complete"}
      </button>
      <button type="button" disabled={saving} className="btn-secondary" onClick={onClose}>Close</button>
    </div>
  </form>;
}
