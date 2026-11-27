"use client";

import { useMemo, useState, type FormEvent } from "react";
import { plannerConflictFields } from "@/lib/planner-offline";
import { localSlotInstants } from "@/lib/planner-timezone";

type Schedule = { title: string; startsAt: string; endsAt: string; timeZone: string };

export function PlannerSlotEditor({ slot, busy, onSave, onClose }: {
  slot: Schedule & { customActivityId?: string | null };
  busy: boolean;
  onSave: (schedule: Schedule) => void;
  onClose: () => void;
}) {
  const [initial] = useState(() => plannerConflictFields(slot));
  const [title, setTitle] = useState(slot.title);
  const [date, setDate] = useState(initial.date);
  const [time, setTime] = useState(initial.time);
  const [timeZone, setTimeZone] = useState(slot.timeZone);
  const [duration, setDuration] = useState(initial.duration);
  const [occurrence, setOccurrence] = useState("");
  const [error, setError] = useState("");
  const sameTime = date === initial.date && time === initial.time && timeZone.trim() === slot.timeZone;
  const matches = useMemo(() => {
    if (sameTime) return [slot.startsAt];
    try { return localSlotInstants(date, time, timeZone.trim()); }
    catch { return []; }
  }, [sameTime, slot.startsAt, date, time, timeZone]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const startsAt = matches.length === 1 ? matches[0] : matches.find(value => value === occurrence);
    const keepDuration = duration === initial.duration;
    const minutes = Number(duration);
    if (!title.trim() || !startsAt || (!keepDuration && (!Number.isSafeInteger(minutes) || minutes < 1 || minutes > 1440))) {
      setError("Enter a valid title, local time and duration. Choose an occurrence if the time repeats.");
      return;
    }
    const elapsed = keepDuration ? Date.parse(slot.endsAt) - Date.parse(slot.startsAt) : minutes * 60_000;
    onSave({ title: title.trim(), startsAt, endsAt: new Date(Date.parse(startsAt) + elapsed).toISOString(), timeZone: timeZone.trim() });
  }

  return <form aria-label="Edit synced activity" onSubmit={submit} className="space-y-2 rounded-lg border p-3 text-sm">
    <h3 className="font-semibold">Edit synced activity</h3>
    <fieldset disabled={busy} className="grid gap-2 sm:grid-cols-2">
      <label>Activity title<input className="block w-full rounded border px-2" required maxLength={160} value={title}
        readOnly={Boolean(slot.customActivityId)} onChange={event => setTitle(event.target.value)} /></label>
      <label>Date<input className="block w-full rounded border px-2" required type="date" value={date} onChange={event => setDate(event.target.value)} /></label>
      <label>Start time<input className="block w-full rounded border px-2" required type="time" value={time} onChange={event => setTime(event.target.value)} /></label>
      <label>Duration (minutes)<input className="block w-full rounded border px-2" required inputMode="decimal" value={duration} onChange={event => setDuration(event.target.value)} /></label>
      <label>Time zone<input className="block w-full rounded border px-2" required maxLength={80} value={timeZone} onChange={event => setTimeZone(event.target.value)} /></label>
      {matches.length > 1 && <label>Repeated local time
        <select className="block w-full rounded border px-2" required value={occurrence} onChange={event => setOccurrence(event.target.value)}>
          <option value="">Choose an occurrence</option>
          {matches.map(value => <option key={value} value={value}>{value}</option>)}
        </select>
      </label>}
    </fieldset>
    {error && <p role="alert">{error}</p>}
    <button type="submit" className="btn-primary" disabled={busy}>Queue activity edit</button>
    <button type="button" className="btn-secondary ml-2" disabled={busy} onClick={onClose}>Close editor</button>
  </form>;
}
