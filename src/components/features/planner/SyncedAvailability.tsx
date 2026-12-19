"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useAppStore } from "@/lib/store";
import {
  isValidQueuedAvailability, markQueuedAvailabilityConflict, pendingQueuedAvailability, removeQueuedAvailability,
  storeQueuedAvailability, submitQueuedAvailability,
} from "@/lib/planner-offline";
import type { AvailabilityReplayResult, QueuedAvailability } from "@/lib/planner-offline";

type Window = { dayOfWeek: number; startHour: number; endHour: number };
type Availability = QueuedAvailability["availability"];
type AvailabilityState = { availability: Availability | null; revision: number };
const emptyAvailability: Availability = { timeZone: "UTC", windows: [] };
const endpoint = "/api/v1/planner/availability";
const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const field = "rounded-lg border border-[var(--color-border)] px-2 py-1 text-sm";

async function fetchAvailability(subject: string, signal?: AbortSignal): Promise<AvailabilityState> {
  const response = await fetch(endpoint, { signal, headers: { "X-Escapade-Subject": subject }, cache: "no-store" });
  if (!response.ok) throw new Error("Availability unavailable");
  return response.json();
}

export function SyncedAvailability({ subject }: { subject: string }) {
  const browserWindows = useAppStore(state => state.availabilityWindows);
  const [draft, setDraft] = useState<Availability>(emptyAvailability);
  const [revision, setRevision] = useState<number | null>(null);
  const [pending, setPending] = useState<QueuedAvailability | null>(null);
  const [conflicted, setConflicted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const activeSubject = useRef(subject);
  const inFlight = useRef(new Set<string>());
  activeSubject.current = subject;

  const applyReplayResult = useCallback(async (entry: QueuedAvailability, result: AvailabilityReplayResult, signal?: AbortSignal) => {
    if (signal?.aborted || activeSubject.current !== entry.subject) return;
    const current = await pendingQueuedAvailability(entry.subject).catch(() => null);
    if (signal?.aborted || activeSubject.current !== entry.subject || current?.operationId !== entry.operationId) return;
    if (result === "pending") {
      setPending(entry);
      setMessage("Availability is saved on this device and will sync when online.");
      return;
    }
    if (result === "session_changed") {
      setPending(entry);
      setRevision(null);
      setError("Your session changed. The queued availability remains with its original account.");
      return;
    }
    if (result === "rejected") {
      setPending(entry);
      setError("The server rejected these hours. Review the timezone and windows, then save again.");
      return;
    }

    if (result.status === "saved") {
      const removed = await removeQueuedAvailability(entry);
      const remaining = await pendingQueuedAvailability(entry.subject);
      if (!removed || remaining || signal?.aborted || activeSubject.current !== entry.subject) return;
      setPending(null);
      setDraft(result.state.availability ?? emptyAvailability);
      setRevision(result.state.revision);
      setConflicted(false);
      setMessage("Synced availability saved.");
      setError("");
      return;
    }

    const marked = await markQueuedAvailabilityConflict(entry, result.message);
    const latest = await pendingQueuedAvailability(entry.subject);
    if (!marked || latest?.operationId !== entry.operationId || signal?.aborted || activeSubject.current !== entry.subject) return;
    setPending(latest);
    setConflicted(true);
    if (result.state) setRevision(result.state.revision);
    setError(result.message);
  }, []);

  const replayQueued = useCallback(async (entry: QueuedAvailability, signal?: AbortSignal) => {
    const key = `${entry.subject}:${entry.operationId}`;
    if (inFlight.current.has(key)) return;
    inFlight.current.add(key);
    setSaving(true);
    try {
      const result = await submitQueuedAvailability(entry, signal);
      await applyReplayResult(entry, result, signal);
    } catch {
      if (!signal?.aborted && activeSubject.current === entry.subject) {
        const current = await pendingQueuedAvailability(entry.subject).catch(() => null);
        if (current?.operationId === entry.operationId) {
          setPending(current);
          setMessage("Availability is saved on this device and will sync when online.");
        }
      }
    } finally {
      inFlight.current.delete(key);
      if (activeSubject.current === entry.subject) setSaving(false);
    }
  }, [applyReplayResult]);

  const retryQueued = useCallback(async (signal?: AbortSignal) => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    const entry = await pendingQueuedAvailability(subject);
    if (!entry || signal?.aborted || activeSubject.current !== subject) return;
    setPending(entry);
    if (!isValidQueuedAvailability(entry)) {
      setDraft(emptyAvailability);
      setRevision(null);
      setConflicted(true);
      setError("The saved availability draft has an unsupported or invalid format. Replace it with the latest saved hours.");
      return;
    }
    setDraft(entry.availability);
    setRevision(entry.expectedRevision);
    if (entry.conflict) {
      setConflicted(true);
      setError(entry.conflict);
      return;
    }
    await replayQueued(entry, signal);
  }, [replayQueued, subject]);

  useEffect(() => {
    const controller = new AbortController();
    setDraft(emptyAvailability);
    setRevision(null);
    setPending(null);
    setConflicted(false);
    setSaving(false);
    setMessage("");
    setError("");
    const load = async () => {
      try {
        const queued = await pendingQueuedAvailability(subject);
        if (controller.signal.aborted || activeSubject.current !== subject) return;
        if (queued) {
          setPending(queued);
          if (!isValidQueuedAvailability(queued)) {
            setDraft(emptyAvailability);
            setRevision(null);
            setConflicted(true);
            setError("The saved availability draft has an unsupported or invalid format. Replace it with the latest saved hours.");
            return;
          }
          setDraft(queued.availability);
          setRevision(queued.expectedRevision);
          if (queued.conflict) {
            setConflicted(true);
            setError(queued.conflict);
          } else if (navigator.onLine) await replayQueued(queued, controller.signal);
          else setMessage("Availability is saved on this device and will sync when online.");
          return;
        }
        const data = await fetchAvailability(subject, controller.signal);
        if (controller.signal.aborted || activeSubject.current !== subject) return;
        setDraft(data.availability ?? emptyAvailability);
        setRevision(data.revision);
      } catch {
        if (!controller.signal.aborted && activeSubject.current === subject) {
          setError("Could not load saved availability. Reconnect and retry.");
        }
      }
    };
    const onOnline = () => { void retryQueued(controller.signal); };
    window.addEventListener("online", onOnline);
    void load();
    return () => {
      controller.abort();
      window.removeEventListener("online", onOnline);
    };
  }, [subject, replayQueued, retryQueued]);

  function changeWindow(index: number, patch: Partial<Window>) {
    setDraft(previous => ({ ...previous, windows: previous.windows.map((row, i) => i === index ? { ...row, ...patch } : row) }));
    setMessage("");
  }

  async function loadLatest() {
    setSaving(true);
    setError("");
    try {
      const data = await fetchAvailability(subject);
      const queued = pending;
      if (queued) await removeQueuedAvailability(queued);
      const remaining = await pendingQueuedAvailability(subject);
      if (activeSubject.current !== subject) return;
      if (remaining) {
        setPending(remaining);
        if (!isValidQueuedAvailability(remaining)) {
          setDraft(emptyAvailability);
          setRevision(null);
          setConflicted(true);
          setError("The saved availability draft has an unsupported or invalid format. Replace it with the latest saved hours.");
          return;
        }
        setDraft(remaining.availability);
        setRevision(remaining.expectedRevision);
        setConflicted(Boolean(remaining.conflict));
        setError(remaining.conflict ?? "A newer availability draft is still queued on this device.");
        return;
      }
      setDraft(data.availability ?? emptyAvailability);
      setRevision(data.revision);
      setPending(null);
      setConflicted(false);
      setMessage("Latest availability loaded.");
    } catch {
      setError("Could not load the latest availability. Try again.");
    } finally {
      setSaving(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (revision === null || conflicted || saving) return;
    setSaving(true); setError(""); setMessage("");
    try {
      const entry: QueuedAvailability = {
        kind: "availability", version: 1, subject, operationId: crypto.randomUUID(),
        expectedRevision: pending?.expectedRevision ?? revision, availability: draft,
      };
      await storeQueuedAvailability(entry);
      if (activeSubject.current !== subject) return;
      setPending(entry);
      if (!navigator.onLine) {
        setMessage("Availability is saved on this device and will sync when online.");
        return;
      }
      await replayQueued(entry);
    } catch {
      if (activeSubject.current === subject) setError("Could not save availability on this device. No server update was sent.");
    }
    finally { setSaving(false); }
  }

  return <section className="card space-y-3 p-4" aria-label="Synced availability">
    <h2 className="text-sm font-semibold">Synced availability</h2>
    <p className="text-sm text-[var(--color-text-secondary)]">Itinerary drafts use these weekly hours. Leave the list empty if any time works.</p>
    {revision === null && !error && <p role="status" className="text-sm">Loading availability…</p>}
    {error && <p role="alert" className="text-sm text-[var(--color-text-error)]">{error}</p>}
    {message && <p role="status" className="text-sm">{message}</p>}
    {pending && !conflicted && <button type="button" className="btn-secondary"
      disabled={saving || (typeof navigator !== "undefined" && !navigator.onLine)}
      onClick={() => void retryQueued()}>Retry availability sync</button>}
    {conflicted && <button type="button" className="btn-secondary" disabled={saving}
      onClick={() => void loadLatest()}>Replace draft with saved availability</button>}
    {revision !== null && <form onSubmit={save}>
      <fieldset disabled={saving || conflicted} className="space-y-3">
        <label className="block text-sm">Timezone
          <input className={field + " ml-2"} required maxLength={80} value={draft.timeZone} onChange={event => {
            const timeZone = event.target.value;
            setDraft(previous => ({ ...previous, timeZone })); setMessage("");
          }} />
        </label>
        <button type="button" className="btn-secondary" onClick={() => {
          setDraft(previous => ({ ...previous, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }));
          setMessage("");
        }}>Use device timezone</button>
        {draft.windows.map((row, index) => <div key={index} className="flex flex-wrap items-end gap-2">
          <label className="text-sm">Day
            <select className={field + " block"} value={row.dayOfWeek}
              onChange={event => changeWindow(index, { dayOfWeek: Number(event.target.value) })}>
              {days.map((day, value) => <option key={day} value={value}>{day}</option>)}
            </select>
          </label>
          <label className="text-sm">Start hour
            <input className={field + " block w-20"} type="number" required min={0} max={23}
              value={Number.isNaN(row.startHour) ? "" : row.startHour} onChange={event => changeWindow(index, { startHour: event.target.valueAsNumber })} />
          </label>
          <label className="text-sm">End hour
            <input className={field + " block w-20"} type="number" required min={1} max={24}
              value={Number.isNaN(row.endHour) ? "" : row.endHour} onChange={event => changeWindow(index, { endHour: event.target.valueAsNumber })} />
          </label>
          <button type="button" className="btn-secondary" aria-label={"Remove " + days[row.dayOfWeek] + " availability window"} onClick={() => {
            setDraft(previous => ({ ...previous, windows: previous.windows.filter((_, i) => i !== index) }));
            setMessage("");
          }}>Remove</button>
        </div>)}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary" disabled={draft.windows.length >= 42} onClick={() => {
            setDraft(previous => ({ ...previous, windows: [...previous.windows, { dayOfWeek: 6, startHour: 9, endHour: 17 }] }));
            setMessage("");
          }}>Add hours</button>
          {browserWindows.length > 0 && draft.windows.length === 0 && <button type="button" className="btn-secondary" onClick={() => {
            setDraft({ timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
              windows: browserWindows.map(({ dayOfWeek, startHour, endHour }) => ({ dayOfWeek, startHour, endHour })) });
            setMessage("");
          }}>Copy browser hours</button>}
          <button type="submit" className="btn-primary" disabled={conflicted}>{saving ? "Saving…" : "Save availability"}</button>
        </div>
      </fieldset>
    </form>}
  </section>;
}
