"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { LinkSlotBudget } from "./LinkSlotBudget";
import { formatLedgerAmount } from "@/lib/budget-display";
import { localSlotInstants } from "@/lib/planner-timezone";

type Slot = { id: string; title: string; startsAt: string; endsAt: string; timeZone: string;
  budget: { amountMinor: string; currency: string; settled: boolean } | null };
type SlotPage = { slots: Slot[]; nextCursor: string | null };
const field = "w-full rounded-lg border border-[var(--color-border)] px-2 py-1.5 text-sm";
const endpoint = "/api/v1/planner/slots";

export function SyncedPlannerSlots({ from, to }: { from: string; to: string }) {
  const [slots, setSlots] = useState<Slot[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [linkId, setLinkId] = useState("");
  const [cancelId, setCancelId] = useState("");
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("09:00");
  const [timeZone, setTimeZone] = useState("UTC");
  const [duration, setDuration] = useState("60");
  const [occurrence, setOccurrence] = useState("");
  const retry = useRef<{ payload: string; id: string } | null>(null);
  const range = useMemo(() => new URLSearchParams({ from, to }).toString(), [from, to]);
  const matches = useMemo(() => {
    try { return localSlotInstants(date, time, timeZone.trim()); }
    catch { return null; }
  }, [date, time, timeZone]);

  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint + "?" + range, { signal: controller.signal, cache: "no-store" }).then(async response => {
      if (!response.ok) throw new Error("Planner unavailable");
      const page: SlotPage = await response.json();
      if (controller.signal.aborted) return;
      setSlots(page.slots);
      setCursor(page.nextCursor);
    }).catch(() => {
      if (!controller.signal.aborted) setError("Could not load synced activities.");
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [range, version]);

  async function loadMore() {
    if (!cursor || busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(endpoint + "?" + range + "&after=" + encodeURIComponent(cursor), { cache: "no-store" });
      if (!response.ok) throw new Error("Planner unavailable");
      const page: SlotPage = await response.json();
      setSlots(items => [...items, ...page.slots]);
      setCursor(page.nextCursor);
    } catch { setError("Could not load more activities."); }
    finally { setBusy(false); }
  }

  async function createSlot(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const startsAt = matches?.length === 1 ? matches[0] : matches?.find(value => value === occurrence);
    const minutes = Number(duration);
    if (!startsAt || !title.trim() || !Number.isSafeInteger(minutes) || minutes < 1 || minutes > 1440) {
      setError("Enter a valid time, title and duration, and choose an occurrence if the time repeats.");
      return;
    }
    const endsAt = new Date(Date.parse(startsAt) + minutes * 60_000).toISOString();
    const data = { title: title.trim(), startsAt, endsAt, timeZone: timeZone.trim() };
    const payload = JSON.stringify(data);
    const operationId = retry.current?.payload === payload ? retry.current.id : crypto.randomUUID();
    retry.current = { payload, id: operationId };
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...data, operationId }) });
      if (!response.ok) {
        const { code }: { code?: string } = await response.json();
        setError(code === "slot_overlaps" ? "This time overlaps a synced activity."
          : "Could not save the activity. Retry with the same details.");
        return;
      }
      retry.current = null;
      setTitle("");
      setNotice(startsAt >= to || endsAt <= from ? "Activity saved outside the displayed week." : "Synced activity saved.");
      setLoading(true); setVersion(value => value + 1);
    } catch { setError("Connection interrupted. Retry with the same details."); }
    finally { setBusy(false); }
  }

  async function cancelSlot(id: string) {
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(endpoint + "/" + encodeURIComponent(id), { method: "DELETE" });
      if (!response.ok) throw new Error("Cancellation unavailable");
      setSlots(items => items.filter(item => item.id !== id));
      setCancelId("");
      setNotice("Synced activity cancelled.");
    } catch { setError("Could not confirm cancellation. Try again."); }
    finally { setBusy(false); }
  }

  return (
    <section className="card space-y-4 p-4" aria-label="Synced schedule">
      <h2 className="text-sm font-semibold">Synced schedule</h2>
      {loading && <p role="status" className="text-sm">Loading synced activities…</p>}
      {!loading && !error && slots.length === 0 && <p className="text-sm">No synced activities this week.</p>}
      {notice && <p role="status" className="text-sm">{notice}</p>}
      {error && <p role="alert" className="text-sm text-[var(--color-error)]">{error}</p>}
      <ul className="divide-y divide-[var(--color-border)]">
        {slots.map(slot => <li key={slot.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
          <div className="mr-auto">
            <p className="font-medium">{slot.title}</p>
            <p className="text-[var(--color-text-secondary)]">{new Date(slot.startsAt).toLocaleString(undefined, {
              timeZone: slot.timeZone, dateStyle: "medium", timeStyle: "short",
            })} · {slot.timeZone}</p>
          </div>
          {slot.budget ? <p>{formatLedgerAmount(slot.budget.amountMinor, slot.budget.currency)} · {slot.budget.settled ? "Settled" : "Committed"}</p>
            : <button type="button" className="btn-secondary" disabled={busy} onClick={() => setLinkId(slot.id)}>Link budget</button>}
          {cancelId === slot.id ? <>
            <button type="button" className="btn-secondary" disabled={busy} onClick={() => cancelSlot(slot.id)}>Confirm cancellation</button>
            <button type="button" className="btn-secondary" disabled={busy} onClick={() => setCancelId("")}>Back</button>
          </> : <button type="button" className="btn-secondary" disabled={busy} onClick={() => setCancelId(slot.id)}>Cancel activity</button>}
          {linkId === slot.id && !slot.budget && <LinkSlotBudget key={slot.id} slot={slot} onClose={() => {
            setLinkId(""); setVersion(value => value + 1);
          }} onSaved={() => {
            setLinkId(""); setNotice("Budget commitment saved."); setVersion(value => value + 1);
          }} />}
        </li>)}
      </ul>
      {cursor && <button type="button" className="btn-secondary" disabled={busy || loading} onClick={loadMore}>Load more activities</button>}
      <form className="space-y-3 border-t border-[var(--color-border)] pt-4" onSubmit={createSlot}>
        <h3 className="text-sm font-semibold">Add synced activity</h3>
        <fieldset disabled={busy} className="grid gap-2 sm:grid-cols-2">
          <label className="text-sm">Title<input className={field} required maxLength={160} value={title} onChange={e => setTitle(e.target.value)} /></label>
          <label className="text-sm">Date<input className={field} type="date" required value={date} onChange={e => { setDate(e.target.value); setOccurrence(""); }} /></label>
          <label className="text-sm">Start time<input className={field} type="time" required value={time} onChange={e => { setTime(e.target.value); setOccurrence(""); }} /></label>
          <label className="text-sm">Duration (minutes)<input className={field} required type="number" min={1} max={1440} step={1} value={duration} onChange={e => setDuration(e.target.value)} /></label>
          <label className="text-sm">Timezone (e.g. America/New_York)<input className={field} required maxLength={80} value={timeZone} onChange={e => { setTimeZone(e.target.value); setOccurrence(""); }} /></label>
          <button type="button" className="btn-secondary self-end" onClick={() => {
            setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone); setOccurrence("");
          }}>Use device timezone</button>
          {date && time && matches === null && <p className="text-sm text-[var(--color-error)]">Enter a recognized timezone.</p>}
          {date && time && matches?.length === 0 && <p className="text-sm text-[var(--color-error)]">This local time does not exist in the selected timezone.</p>}
          {matches && matches.length > 1 && <label className="text-sm">This local time repeats. Choose an occurrence.
            <select className={field} required value={occurrence} onChange={e => setOccurrence(e.target.value)}>
              <option value="">Choose an occurrence</option>
              {matches.map(value => <option key={value} value={value}>{value.replace("T", " ").replace(".000Z", " UTC")}</option>)}
            </select>
          </label>}
        </fieldset>
        <button type="submit" className="btn-primary" disabled={busy}>{busy ? "Saving…" : "Save synced activity"}</button>
      </form>
    </section>
  );
}
