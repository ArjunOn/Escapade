"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useAppStore } from "@/lib/store";
import { defaultTravelMode, isTravelMode, travelModes, type TravelMode } from "@/lib/planner-travel-mode";

type Preferences = { interests: string[]; vibes: string[]; travelMode: TravelMode };

export function SyncedPreferences({ subject }: { subject: string }) {
  const profile = useAppStore(state => state.userProfile);
  const [interests, setInterests] = useState("");
  const [vibes, setVibes] = useState("");
  const [travelMode, setTravelMode] = useState<TravelMode>(defaultTravelMode);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/v1/planner/preferences", { cache: "no-store", signal: controller.signal, headers: { "X-Escapade-Subject": subject } })
      .then(async response => {
        if (!response.ok) throw new Error("Preferences unavailable");
        const data: { preferences: Preferences | null } = await response.json();
        if (controller.signal.aborted) return;
        setInterests(data.preferences?.interests.join("\n") ?? "");
        setVibes(data.preferences?.vibes.join("\n") ?? "");
        setTravelMode(data.preferences?.travelMode ?? defaultTravelMode);
        setReady(true);
      }).catch(() => { if (!controller.signal.aborted) setError("Could not load synced preferences. Reload to try again."); });
    return () => controller.abort();
  }, [subject]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || saving) return;
    const lines = (value: string) => value.split(/\r?\n/).map(label => label.trim()).filter(Boolean);
    setSaving(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/v1/planner/preferences", {
        method: "PUT", headers: { "Content-Type": "application/json", "X-Escapade-Subject": subject },
        body: JSON.stringify({ interests: lines(interests), vibes: lines(vibes), travelMode }),
      });
      if (response.status === 401 || response.status === 403) {
        setReady(false);
        setError("Your session changed. Reload to view the current account.");
        return;
      }
      if (!response.ok) {
        setError(response.status === 400 ? "Use up to 24 labels per list, with at most 48 characters each."
          : "Could not save synced preferences. Try again.");
        return;
      }
      const { preferences }: { preferences: Preferences } = await response.json();
      setInterests(preferences.interests.join("\n"));
      setVibes(preferences.vibes.join("\n"));
      setTravelMode(preferences.travelMode);
      setMessage("Synced preferences saved.");
    } catch { setError("Could not save synced preferences. Try again."); }
    finally { setSaving(false); }
  }

  return <section className="card space-y-3 p-4" aria-label="Synced interests">
    <h2 className="text-sm font-semibold">Synced interests</h2>
    <p className="text-sm text-[var(--color-text-secondary)]">These preferences rank recommendations and itinerary drafts. Enter one label per line.</p>
    {!ready && !error && <p role="status">Loading preferences…</p>}
    {error && <p role="alert" className="text-sm text-[var(--color-text-error)]">{error}</p>}
    {message && <p role="status">{message}</p>}
    {ready && <form onSubmit={save}>
      <fieldset disabled={saving} className="space-y-3">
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
          <button type="submit" className="btn-primary">{saving ? "Saving…" : "Save preferences"}</button>
        </div>
      </fieldset>
    </form>}
  </section>;
}
