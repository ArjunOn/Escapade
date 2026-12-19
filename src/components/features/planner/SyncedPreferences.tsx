"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useAppStore } from "@/lib/store";
import {
  isValidQueuedPreferences, markQueuedPreferencesConflict, pendingQueuedPreferences, removeQueuedPreferences,
  storeQueuedPreferences, submitQueuedPreferences,
} from "@/lib/planner-offline";
import type { PlannerPreferencesState, PreferencesReplayResult, QueuedPreferences } from "@/lib/planner-offline";
import { defaultTravelMode, isTravelMode, travelModes, type TravelMode } from "@/lib/planner-travel-mode";

const endpoint = "/api/v1/planner/preferences";

async function fetchPreferences(subject: string, signal?: AbortSignal): Promise<PlannerPreferencesState> {
  const response = await fetch(endpoint, { signal, headers: { "X-Escapade-Subject": subject }, cache: "no-store" });
  if (!response.ok) throw new Error("Preferences unavailable");
  return response.json();
}

export function SyncedPreferences({ subject }: { subject: string }) {
  const profile = useAppStore(state => state.userProfile);
  const [interests, setInterests] = useState("");
  const [vibes, setVibes] = useState("");
  const [travelMode, setTravelMode] = useState<TravelMode>(defaultTravelMode);
  const [revision, setRevision] = useState<number | null>(null);
  const [pending, setPending] = useState<QueuedPreferences | null>(null);
  const [conflicted, setConflicted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const activeSubject = useRef(subject);
  const inFlight = useRef(new Set<string>());
  activeSubject.current = subject;

  const applyReplayResult = useCallback(async (entry: QueuedPreferences, result: PreferencesReplayResult, signal?: AbortSignal) => {
    if (signal?.aborted || activeSubject.current !== entry.subject) return;
    const current = await pendingQueuedPreferences(entry.subject).catch(() => null);
    if (signal?.aborted || activeSubject.current !== entry.subject || current?.operationId !== entry.operationId) return;
    if (result === "pending") {
      setPending(entry);
      setMessage("Preferences are saved on this device and will sync when online.");
      return;
    }
    if (result === "session_changed") {
      setPending(entry);
      setRevision(null);
      setError("Your session changed. The queued preferences remain with their original account.");
      return;
    }
    if (result === "rejected") {
      setPending(entry);
      setError("The server rejected these preferences. Review the labels and try saving again.");
      return;
    }
    if (result.status === "saved") {
      const removed = await removeQueuedPreferences(entry);
      const remaining = await pendingQueuedPreferences(entry.subject);
      if (!removed || remaining || signal?.aborted || activeSubject.current !== entry.subject) return;
      setPending(null);
      setInterests(result.state.preferences?.interests.join("\n") ?? "");
      setVibes(result.state.preferences?.vibes.join("\n") ?? "");
      setTravelMode(result.state.preferences?.travelMode as TravelMode ?? defaultTravelMode);
      setRevision(result.state.revision);
      setConflicted(false);
      setError("");
      setMessage("Synced preferences saved.");
      return;
    }

    const marked = await markQueuedPreferencesConflict(entry, result.message);
    const latest = await pendingQueuedPreferences(entry.subject);
    if (!marked || latest?.operationId !== entry.operationId || signal?.aborted || activeSubject.current !== entry.subject) return;
    setPending(latest);
    setConflicted(true);
    if (result.state) setRevision(result.state.revision);
    setError(result.message);
  }, []);

  const replayQueued = useCallback(async (entry: QueuedPreferences, signal?: AbortSignal) => {
    const key = `${entry.subject}:${entry.operationId}`;
    if (inFlight.current.has(key)) return;
    inFlight.current.add(key);
    setSaving(true);
    try {
      await applyReplayResult(entry, await submitQueuedPreferences(entry, signal), signal);
    } catch {
      if (!signal?.aborted && activeSubject.current === entry.subject) {
        const current = await pendingQueuedPreferences(entry.subject).catch(() => null);
        if (current?.operationId === entry.operationId) {
          setPending(current);
          setMessage("Preferences are saved on this device and will sync when online.");
        }
      }
    } finally {
      inFlight.current.delete(key);
      if (activeSubject.current === entry.subject) setSaving(false);
    }
  }, [applyReplayResult]);

  const retryQueued = useCallback(async (signal?: AbortSignal) => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    const entry = await pendingQueuedPreferences(subject);
    if (!entry || signal?.aborted || activeSubject.current !== subject) return;
    setPending(entry);
    if (!isValidQueuedPreferences(entry)) {
      setInterests("");
      setVibes("");
      setTravelMode(defaultTravelMode);
      setRevision(null);
      setConflicted(true);
      setError("The saved preferences draft has an unsupported or invalid format. Replace it with the latest saved preferences.");
      return;
    }
    setInterests(entry.preferences.interests.join("\n"));
    setVibes(entry.preferences.vibes.join("\n"));
    setTravelMode(isTravelMode(entry.preferences.travelMode) ? entry.preferences.travelMode : defaultTravelMode);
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
    setInterests("");
    setVibes("");
    setTravelMode(defaultTravelMode);
    setRevision(null);
    setPending(null);
    setConflicted(false);
    setSaving(false);
    setError("");
    setMessage("");
    const load = async () => {
      try {
        const queued = await pendingQueuedPreferences(subject);
        if (controller.signal.aborted || activeSubject.current !== subject) return;
        if (queued) {
          setPending(queued);
          if (!isValidQueuedPreferences(queued)) {
            setInterests("");
            setVibes("");
            setTravelMode(defaultTravelMode);
            setRevision(null);
            setConflicted(true);
            setError("The saved preferences draft has an unsupported or invalid format. Replace it with the latest saved preferences.");
            return;
          }
          setInterests(queued.preferences.interests.join("\n"));
          setVibes(queued.preferences.vibes.join("\n"));
          setTravelMode(isTravelMode(queued.preferences.travelMode) ? queued.preferences.travelMode : defaultTravelMode);
          setRevision(queued.expectedRevision);
          if (queued.conflict) {
            setConflicted(true);
            setError(queued.conflict);
          } else if (navigator.onLine) await replayQueued(queued, controller.signal);
          else setMessage("Preferences are saved on this device and will sync when online.");
          return;
        }
        const state = await fetchPreferences(subject, controller.signal);
        if (controller.signal.aborted || activeSubject.current !== subject) return;
        setInterests(state.preferences?.interests.join("\n") ?? "");
        setVibes(state.preferences?.vibes.join("\n") ?? "");
        setTravelMode(isTravelMode(state.preferences?.travelMode) ? state.preferences.travelMode : defaultTravelMode);
        setRevision(state.revision);
      } catch {
        if (!controller.signal.aborted && activeSubject.current === subject) {
          setError("Could not load synced preferences. Reconnect and retry.");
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

  async function loadLatest() {
    setSaving(true);
    setError("");
    try {
      const state = await fetchPreferences(subject);
      if (pending) await removeQueuedPreferences(pending);
      const remaining = await pendingQueuedPreferences(subject);
      if (activeSubject.current !== subject) return;
      if (remaining) {
        setPending(remaining);
        if (!isValidQueuedPreferences(remaining)) {
          setInterests("");
          setVibes("");
          setTravelMode(defaultTravelMode);
          setRevision(null);
          setConflicted(true);
          setError("The saved preferences draft has an unsupported or invalid format. Replace it with the latest saved preferences.");
          return;
        }
        setInterests(remaining.preferences.interests.join("\n"));
        setVibes(remaining.preferences.vibes.join("\n"));
        setTravelMode(isTravelMode(remaining.preferences.travelMode) ? remaining.preferences.travelMode : defaultTravelMode);
        setRevision(remaining.expectedRevision);
        setConflicted(Boolean(remaining.conflict));
        setError(remaining.conflict ?? "A newer preferences draft is still queued on this device.");
        return;
      }
      setPending(null);
      setInterests(state.preferences?.interests.join("\n") ?? "");
      setVibes(state.preferences?.vibes.join("\n") ?? "");
      setTravelMode(isTravelMode(state.preferences?.travelMode) ? state.preferences.travelMode : defaultTravelMode);
      setRevision(state.revision);
      setConflicted(false);
      setMessage("Latest preferences loaded.");
    } catch {
      setError("Could not load the latest preferences. Try again.");
    } finally {
      setSaving(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (revision === null || conflicted || saving) return;
    const lines = (value: string) => value.split(/\r?\n/).map(label => label.trim()).filter(Boolean);
    setSaving(true); setError(""); setMessage("");
    try {
      const entry: QueuedPreferences = {
        kind: "preferences", version: 1, subject, operationId: crypto.randomUUID(),
        expectedRevision: pending?.expectedRevision ?? revision,
        preferences: { interests: lines(interests), vibes: lines(vibes), travelMode },
      };
      await storeQueuedPreferences(entry);
      if (activeSubject.current !== subject) return;
      setPending(entry);
      if (!navigator.onLine) {
        setMessage("Preferences are saved on this device and will sync when online.");
        return;
      }
      await replayQueued(entry);
    } catch {
      if (activeSubject.current === subject) setError("Could not save preferences on this device. No server update was sent.");
    } finally { setSaving(false); }
  }

  return <section className="card space-y-3 p-4" aria-label="Synced interests">
    <h2 className="text-sm font-semibold">Synced interests</h2>
    <p className="text-sm text-[var(--color-text-secondary)]">These preferences rank recommendations and itinerary drafts. Enter one label per line.</p>
    {revision === null && !error && <p role="status">Loading preferences…</p>}
    {error && <p role="alert" className="text-sm text-[var(--color-text-error)]">{error}</p>}
    {message && <p role="status">{message}</p>}
    {pending && !conflicted && <button type="button" className="btn-secondary"
      disabled={saving || (typeof navigator !== "undefined" && !navigator.onLine)}
      onClick={() => void retryQueued()}>Retry preference sync</button>}
    {conflicted && <button type="button" className="btn-secondary" disabled={saving}
      onClick={() => void loadLatest()}>Replace draft with saved preferences</button>}
    {revision !== null && <form onSubmit={save}>
      <fieldset disabled={saving || conflicted} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">Interests<textarea rows={4} maxLength={1200} value={interests}
            onChange={event => { setInterests(event.target.value); setMessage(""); }}
            className="block w-full rounded-lg border border-[var(--color-border)] p-2" /></label>
          <label className="text-sm">Preferred vibes<textarea rows={4} maxLength={1200} value={vibes}
            onChange={event => { setVibes(event.target.value); setMessage(""); }}
            className="block w-full rounded-lg border border-[var(--color-border)] p-2" /></label>
        </div>
        <label className="block text-sm">Travel estimate
          <select value={travelMode} onChange={event => {
            if (isTravelMode(event.target.value)) setTravelMode(event.target.value);
            setMessage("");
          }} className="block rounded-lg border border-[var(--color-border)] p-2">
            {Object.entries(travelModes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <p className="text-sm text-[var(--color-text-secondary)]">Used for straight-line estimates when planning or saving. Existing activities stay scheduled when you change this setting.</p>
        <div className="flex flex-wrap gap-2">
          {profile && <button type="button" className="btn-secondary" onClick={() => {
            setInterests(profile.preferences.join("\n")); setVibes(profile.vibes.join("\n")); setMessage("");
          }}>Copy browser preferences</button>}
          <button type="submit" className="btn-primary" disabled={conflicted}>{saving ? "Saving…" : "Save preferences"}</button>
        </div>
      </fieldset>
    </form>}
  </section>;
}
