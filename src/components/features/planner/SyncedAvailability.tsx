"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useAppStore } from "@/lib/store";

type Window = { dayOfWeek: number; startHour: number; endHour: number };
type Availability = { timeZone: string; windows: Window[] };
const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const field = "rounded-lg border border-[var(--color-border)] px-2 py-1 text-sm";

export function SyncedAvailability({ subject }: { subject: string }) {
  const browserWindows = useAppStore(state => state.availabilityWindows);
  const [draft, setDraft] = useState<Availability>({ timeZone: "UTC", windows: [] });
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/v1/planner/availability", { signal: controller.signal, headers: { "X-Escapade-Subject": subject }, cache: "no-store" }).then(async response => {
      if (!response.ok) throw new Error("Availability unavailable");
      const data: { availability: Availability | null } = await response.json();
      if (controller.signal.aborted) return;
      if (data.availability) setDraft(data.availability);
      setReady(true);
    }).catch(() => {
      if (!controller.signal.aborted) setError("Could not load saved availability. Reload to try again.");
    });
    return () => controller.abort();
  }, [subject]);

  function changeWindow(index: number, patch: Partial<Window>) {
    setDraft(previous => ({ ...previous, windows: previous.windows.map((row, i) => i === index ? { ...row, ...patch } : row) }));
    setMessage("");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || saving) return;
    setSaving(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/v1/planner/availability", {
        method: "PUT", headers: { "Content-Type": "application/json", "X-Escapade-Subject": subject }, body: JSON.stringify(draft),
      });
      if (response.status === 401 || response.status === 403) {
        setReady(false);
        setError("Your session changed. Reload to view the current account.");
        return;
      }
      if (!response.ok) {
        setError(response.status === 400 ? "Check the timezone and make sure hours are valid and do not overlap."
          : "Could not save availability. Try again.");
        return;
      }
      const data: { availability: Availability } = await response.json();
      setDraft(data.availability);
      setMessage("Synced availability saved.");
    } catch { setError("Could not save availability. Try again."); }
    finally { setSaving(false); }
  }

  return <section className="card space-y-3 p-4" aria-label="Synced availability">
    <h2 className="text-sm font-semibold">Synced availability</h2>
    <p className="text-sm text-[var(--color-text-secondary)]">Itinerary drafts use these weekly hours. Leave the list empty if any time works.</p>
    {!ready && !error && <p role="status" className="text-sm">Loading availability…</p>}
    {error && <p role="alert" className="text-sm text-[var(--color-text-error)]">{error}</p>}
    {message && <p role="status" className="text-sm">{message}</p>}
    {ready && <form onSubmit={save}>
      <fieldset disabled={saving} className="space-y-3">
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
          <button type="submit" className="btn-primary">{saving ? "Saving…" : "Save availability"}</button>
        </div>
      </fieldset>
    </form>}
  </section>;
}
