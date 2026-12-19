"use client";

import { LedgerAmount } from "@/components/features/budget/LedgerAmount";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { SlotReflection } from "./SlotReflection";
import { LinkSlotBudget } from "./LinkSlotBudget";
import { PlannerCalendarImport } from "./PlannerCalendarImport";
import { PlannerSyncDevices } from "./PlannerSyncDevices";
import { PlannerSlotEditor } from "./PlannerSlotEditor";
import { clearPendingPlannerSlots, isValidQueuedPlannerOperation, markPlannerConflict, pendingPlannerSlots, plannerConflictFields, readPendingPlannerSlot, removePlannerSlot, resolvePlannerConflict, storePlannerSlot, storePlannerSlotUpdate, submitQueuedPlannerSlot } from "@/lib/planner-offline";
import type { PlannerQueueEntry, QueuedPlannerSlot, QueuedSlotEdit } from "@/lib/planner-offline";
import { localSlotInstants } from "@/lib/planner-timezone";
import { useBrowserLocales } from "@/lib/browser-locales";

type Slot = { id: string; title: string; startsAt: string; endsAt: string; timeZone: string; completedAt: string | null;
  revision: number; customActivityId?: string | null;
  budget: { amountMinor: string; currency: string; settled: boolean } | null };
type SlotPage = { slots: Slot[]; nextCursor: string | null };
const field = "w-full rounded-lg border border-[var(--color-border)] px-2 py-1.5 text-sm";
const endpoint = "/api/v1/planner/slots";

export function SyncedPlannerSlots({ subject, from, to }: { subject: string; from: string; to: string }) {
  const search = useSearchParams();
  const browserLocales = useBrowserLocales();
  const locales = browserLocales ? browserLocales.split(",") : ["en-US"];
  const requestedActivity = search.get("activity");
  const [customActivities, setCustomActivities] = useState<{ id: string; title: string }[]>([]);
  const [customId, setCustomId] = useState(requestedActivity ?? "");
  const custom = customActivities.find(activity => activity.id === customId);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [calendarReminder, setCalendarReminder] = useState("");
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [connectionLost, setConnectionLost] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [linkId, setLinkId] = useState("");
  const [reflection, setReflection] = useState<{ id: string; completed: boolean; revision: number } | null>(null);
  const [cancelId, setCancelId] = useState("");
  const [title, setTitle] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("09:00");
  const [timeZone, setTimeZone] = useState("UTC");
  const [duration, setDuration] = useState("60");
  const [occurrence, setOccurrence] = useState("");
  const syncing = useRef(false);
  const clearingQueue = useRef(false);
  const [confirmQueueClear, setConfirmQueueClear] = useState(false);
  const rerun = useRef(false);
  const syncController = useRef<AbortController | null>(null);
  const [editing, setEditing] = useState<Extract<PlannerQueueEntry, QueuedPlannerSlot> | null>(null);
  const [slotEdit, setSlotEdit] = useState<{ slot: Slot; rejected?: PlannerQueueEntry } | null>(null);
  const [queue, setQueue] = useState<Awaited<ReturnType<typeof pendingPlannerSlots>>>([]);
  const queueFocusTarget = useRef<HTMLHeadingElement>(null);

  const syncQueue = useCallback(async (): Promise<void> => {
    const controller = syncController.current;
    if (!controller || controller.signal.aborted || clearingQueue.current) return;
    if (syncing.current) { rerun.current = true; return; }
    syncing.current = true;
    try {
      const entries = await pendingPlannerSlots(subject);
      if (!controller.signal.aborted) setQueue(entries);
      if (!navigator.onLine) return;
      for (const candidate of entries) {
        if (controller.signal.aborted) break;
        const entry = await readPendingPlannerSlot(candidate);
        if (controller.signal.aborted) break;
        if (!entry || entry.conflict) continue;
        const result = await submitQueuedPlannerSlot(entry, controller.signal);
        if (result === "device_required") {
          if (!controller.signal.aborted) setNotice("Authorize this browser in Planner sync devices to retry queued changes.");
          break;
        }
        if (result === "pending") {
          if (!controller.signal.aborted) setNotice("Sync could not finish. Your changes are still queued. Try Retry sync.");
          break;
        }
        if (result === "saved") {
          await removePlannerSlot(entry);
          if (!controller.signal.aborted) {
            setNotice(entry.kind === "edit" ? "Activity edit synced." : entry.kind === "cancel" ? "Synced activity cancelled."
              : entry.kind === "complete" ? "Completion synced." : "Activity synced.");
            setVersion(value => value + 1);
          }
        } else {
          await markPlannerConflict(entry, result);
          if ((entry.kind === "edit" || entry.kind === "cancel" || entry.kind === "complete") &&
             !controller.signal.aborted) setVersion(value => value + 1);
        }
      }
      if (!controller.signal.aborted) setQueue(await pendingPlannerSlots(subject));
    } catch {
      if (!controller.signal.aborted) setNotice(navigator.onLine ? "Sync could not finish. Your changes are still queued. Try Retry sync."
        : "Queued activities will retry when connected.");
    } finally {
      syncing.current = false;
      if (rerun.current) { rerun.current = false; void syncQueue(); }
    }
  }, [subject]);

  async function clearBrowserQueue() {
    if (busy || clearingQueue.current) return;
    if (syncing.current) {
      setError("An update is syncing. Wait for it to finish before discarding pending changes.");
      return;
    }
    clearingQueue.current = true;
    setBusy(true);
    setError("");
    try {
      await clearPendingPlannerSlots(subject);
      setQueue([]);
      setEditing(null);
      setSlotEdit(null);
      setConfirmQueueClear(false);
      setNotice("Pending planner changes removed from this browser.");
    } catch {
      setError("Could not remove pending planner changes from this browser.");
    } finally {
      clearingQueue.current = false;
      setBusy(false);
      void syncQueue();
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    syncController.current = controller;
    function onOnline() { setVersion(value => value + 1); void syncQueue(); }
    function onOffline() { setConnectionLost(true); }
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    void syncQueue();
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      controller.abort();
    };
  }, [syncQueue]);
  const range = useMemo(() => new URLSearchParams({ from, to }).toString(), [from, to]);
  const matches = useMemo(() => {
    try { return localSlotInstants(date, time, timeZone.trim()); }
    catch { return null; }
  }, [date, time, timeZone]);

  useEffect(() => {
    const controller = new AbortController();
    async function loadActivities() {
      let after: string | null = null;
      const rows: { id: string; title: string }[] = [];
      do {
        const query: string = after ? "?after=" + encodeURIComponent(after) : "";
        const response = await fetch("/api/v1/activities" + query, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error("Activities unavailable");
        const page: { activities: typeof rows; nextCursor: string | null } = await response.json();
        rows.push(...page.activities); after = page.nextCursor;
      } while (after && !controller.signal.aborted);
      if (!controller.signal.aborted) setCustomActivities(rows);
    }
    loadActivities().catch(() => {
      if (!controller.signal.aborted) setError("Could not load private activities. You can still enter a title.");
    });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      let response: Response;
      try {
        response = await fetch(endpoint + "?" + range, {
          signal: controller.signal, cache: "no-store", headers: { "X-Escapade-Subject": subject },
        });
      } catch {
        if (!controller.signal.aborted) setConnectionLost(true);
        return;
      }
      const page: SlotPage | null = response.ok ? await response.json().catch(() => null) : null;
      if (controller.signal.aborted) return;
      setSlots(page?.slots ?? []);
      setCursor(page?.nextCursor ?? null);
      setLastSyncedAt(page ? Date.now() : null);
      setConnectionLost(false);
      if (!page) setError("Could not load synced activities.");
    }
    void load().finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [range, subject, version]);

  useEffect(() => {
    if (!connectionLost || lastSyncedAt === null) return;
    const expiry = window.setTimeout(() => {
      setSlots([]);
      setCursor(null);
      setLastSyncedAt(null);
    }, Math.max(0, lastSyncedAt + 15 * 60_000 - Date.now()));
    return () => window.clearTimeout(expiry);
  }, [connectionLost, lastSyncedAt]);

  async function loadMore() {
    if (!cursor || busy || connectionLost) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(endpoint + "?" + range + "&after=" + encodeURIComponent(cursor), {
        cache: "no-store", headers: { "X-Escapade-Subject": subject },
      });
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
    const previous = editing ? plannerConflictFields(editing) : null;
    const sameStart = editing && previous?.date === date && previous.time === time &&
      editing.timeZone === timeZone.trim() && ((matches?.length ?? 0) < 2 ||
        Date.parse(occurrence) === Math.floor(Date.parse(editing.startsAt) / 60_000) * 60_000);
    const startsAt = sameStart ? editing.startsAt
      : matches?.length === 1 ? matches[0] : matches?.find(value => value === occurrence);
    const keepDuration = editing && previous?.duration === duration;
    const minutes = Number(duration);
    const chosenTitle = custom?.title ?? title.trim();
    if ((customId && !custom) || !startsAt || !chosenTitle || (!keepDuration && (!Number.isSafeInteger(minutes) || minutes < 1 || minutes > 1440))) {
      setError("Enter a valid time, title and duration, and choose an occurrence if the time repeats.");
      return;
    }
    const elapsed = keepDuration ? Date.parse(editing.endsAt) - Date.parse(editing.startsAt) : minutes * 60_000;
    const endsAt = new Date(Date.parse(startsAt) + elapsed).toISOString();
    if (!custom && Boolean(latitude) !== Boolean(longitude)) {
      setError("Enter both venue coordinates or leave both blank.");
      return;
    }
    const data = { title: chosenTitle, startsAt, endsAt, timeZone: timeZone.trim(), customActivityId: custom?.id,
      ...(!custom && latitude && { lat: Number(latitude), lng: Number(longitude) }) };
    const entry: QueuedPlannerSlot = { ...data, subject, operationId: crypto.randomUUID() };
    setBusy(true); setError(""); setNotice("");
    try {
      if (editing) {
        if (!await resolvePlannerConflict(editing, entry)) {
          setError("This conflict has already changed. Refresh the schedule.");
          return;
        }
        setEditing(null);
      } else {
        await storePlannerSlot(entry);
      }
      setQueue(await pendingPlannerSlots(subject));
      setTitle("");
      setCustomId("");
      setLatitude(""); setLongitude("");
      setNotice("Activity queued for sync.");
      void syncQueue();
    } catch { setError("Could not queue this activity on this device."); }
    finally { setBusy(false); }
  }

  function review(entry: PlannerQueueEntry) {
    if ("slotId" in entry) return;
    try {
      const fields = plannerConflictFields(entry);
      setTitle(entry.title); setCustomId(entry.customActivityId ?? "");
      setLatitude(entry.lat === undefined ? "" : String(entry.lat));
      setLongitude(entry.lng === undefined ? "" : String(entry.lng));
      setDate(fields.date); setTime(fields.time); setDuration(fields.duration);
      setTimeZone(entry.timeZone); setOccurrence(new Date(Math.floor(Date.parse(entry.startsAt) / 60_000) * 60_000).toISOString());
      setEditing(entry); setError(""); setNotice("");
    } catch { setError("This activity has invalid dates. Discard it and create a new one."); }
  }

  async function discard(entry: PlannerQueueEntry) {
    try {
      const supported = isValidQueuedPlannerOperation(entry);
      if (supported) await resolvePlannerConflict(entry);
      else await removePlannerSlot(entry);
      if (editing?.operationId === entry.operationId) setEditing(null);
      if (slotEdit?.rejected?.operationId === entry.operationId) setSlotEdit(null);
      setQueue(await pendingPlannerSlots(subject));
      setNotice(supported ? "Rejected planner update discarded from this browser." : "Damaged planner update discarded from this browser.");
      queueFocusTarget.current?.focus();
    } catch { setError("Could not discard the rejected activity."); }
  }

  async function saveSlotEdit(schedule: Pick<Slot, "title" | "startsAt" | "endsAt" | "timeZone">) {
    if (busy || !slotEdit) return;
    const entry: QueuedSlotEdit = { ...schedule, kind: "edit", version: 1, subject,
      operationId: crypto.randomUUID(), slotId: slotEdit.slot.id, expectedRevision: slotEdit.slot.revision };
    setBusy(true); setError(""); setNotice("");
    try {
      if (slotEdit.rejected) {
        if (!await resolvePlannerConflict(slotEdit.rejected, entry)) {
          setError("The rejected edit has already changed. Refresh the schedule.");
          return;
        }
      } else if (!await storePlannerSlotUpdate(entry)) {
        setQueue(await pendingPlannerSlots(subject));
        setError("An update is already pending for this activity in this browser.");
        return;
      }
      setSlotEdit(null);
      setQueue(await pendingPlannerSlots(subject));
      setNotice("Activity edit queued for sync.");
      void syncQueue();
    } catch { setError("Could not queue the slot edit on this device."); }
    finally { setBusy(false); }
  }

  async function queueSlotAction(id: string, kind: "cancel" | "complete", expectedRevision: number) {
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const stored = await storePlannerSlotUpdate({ kind, version: 1, subject, slotId: id, operationId: kind + ":" + id, expectedRevision });
      if (!stored) {
        setQueue(await pendingPlannerSlots(subject));
        setCancelId("");
        setError("An update is already pending for this activity in this browser.");
        return;
      }
      setQueue(await pendingPlannerSlots(subject));
      setCancelId("");
      setNotice(kind === "cancel" ? "Cancellation queued for sync." : "Completion queued for sync.");
      void syncQueue();
    } catch { setError("Could not queue the activity update on this device."); }
    finally { setBusy(false); }
  }

  async function downloadPlannerFile(kind: "calendar" | "busy times" | "reflections" | "account data") {
    const signal = syncController.current?.signal;
    if (!signal || signal.aborted || exporting || connectionLost) return;
    setExporting(true);
    setError("");
    try {
      const busyOnly = kind === "busy times";
      const calendar = kind === "calendar" || busyOnly;
      const reminder = kind === "calendar" ? calendarReminder : "";
      const path = kind === "account data" ? "/api/v1/account/export"
        : "/api/v1/planner/" + (calendar ? "calendar" : "reflections/export") + "?" + range
          + (busyOnly ? "&mode=busy" : reminder ? "&reminderMinutes=" + encodeURIComponent(reminder) : "");
      const response = await fetch(path, {
        cache: "no-store", signal, headers: { "X-Escapade-Subject": subject },
      });
      if (!response.ok) {
        setError(response.status === 404 && calendar ? "There are no synced activities to export for this week."
          : response.status === 422 ? "There are too many records to download in this file."
          : `Could not download the ${kind}.`);
        return;
      }
      const file = await response.blob();
      if (signal.aborted) return;
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = kind === "account data" ? "escapade-account.json"
        : busyOnly ? "escapade-busy-times.ics"
        : calendar ? (reminder ? "escapade-planner-reminders.ics" : "escapade-planner.ics")
        : "escapade-reflections.json";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      if (!signal.aborted) setError(`Could not download the ${kind}.`);
    } finally {
      if (!signal.aborted) setExporting(false);
    }
  }

  return (
    <section id="synced-schedule" className="card space-y-4 p-4" aria-label="Synced schedule">
      <h2 ref={queueFocusTarget} tabIndex={-1} className="text-sm font-semibold">Synced schedule</h2>
      {!connectionLost && <div className="flex flex-wrap gap-2">
        {slots.length > 0 && <>
          <label className="flex items-center gap-2 text-sm">Calendar reminders
            <select value={calendarReminder} onChange={event => setCalendarReminder(event.target.value)}
              disabled={exporting} className="rounded border px-2 py-1">
              <option value="">None</option>
              <option value="15">15 minutes before</option>
              <option value="30">30 minutes before</option>
              <option value="60">1 hour before</option>
            </select>
          </label>
          <button type="button" className="btn-secondary" disabled={exporting}
            onClick={() => void downloadPlannerFile("calendar")}>Download week as calendar file</button>
        </>}
        {slots.length > 0 && <button type="button" className="btn-secondary" disabled={exporting}
          onClick={() => void downloadPlannerFile("busy times")}>Download busy times only</button>}
        {slots.some(slot => slot.completedAt) && <button type="button" className="btn-secondary" disabled={exporting}
          onClick={() => void downloadPlannerFile("reflections")}>Download private reflections for this week</button>}
        <button type="button" className="btn-secondary" disabled={exporting}
          onClick={() => void downloadPlannerFile("account data")}>Download all synced personal data</button>
        {exporting && <span role="status">Preparing download…</span>}
      </div>}
      {loading && <p role="status" className="text-sm">Loading synced activities…</p>}
      {connectionLost && <p role="status" className="text-sm">{lastSyncedAt === null
        ? "Synced activities are unavailable until you reconnect."
        : `Showing the schedule last synced at ${new Date(lastSyncedAt).toLocaleTimeString(locales)}. It may be out of date.`}</p>}
      {!connectionLost && !loading && !error && slots.length === 0 && <p className="text-sm">No synced activities this week.</p>}
      {notice && <p role="status" className="text-sm">{notice}</p>}
      {error && <p role="alert" className="text-sm text-[var(--color-text-error)]">{error}</p>}
      <ul className="divide-y divide-[var(--color-border)]">
        {slots.map(slot => {
          const pendingUpdate = queue.some(entry => "slotId" in entry && entry.slotId === slot.id);
          return <li key={slot.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
            <div className="mr-auto">
              <p className="font-medium">{slot.title}</p>
              <p className="text-[var(--color-text-secondary)]">
                <time dateTime={slot.startsAt}>{new Date(slot.startsAt).toLocaleString(locales, {
                  timeZone: slot.timeZone, calendar: "gregory", dateStyle: "medium", timeStyle: "short",
                })}</time> · {slot.timeZone}
              </p>
            </div>
            {!slot.completedAt && !pendingUpdate &&
              <button type="button" className="btn-secondary" disabled={busy || slotEdit !== null}
                onClick={() => setSlotEdit({ slot })}>Edit activity</button>}
            {!connectionLost && <>{slot.budget ? <p><LedgerAmount amountMinor={slot.budget.amountMinor} currency={slot.budget.currency} /> · {slot.budget.settled ? "Settled" : "Committed"}</p>
              : !pendingUpdate && <button type="button" className="btn-secondary" disabled={busy} onClick={() => setLinkId(slot.id)}>Link budget</button>}
            {!pendingUpdate && <button type="button"
              className="btn-secondary" disabled={busy || reflection !== null}
              onClick={() => setReflection({ id: slot.id, completed: Boolean(slot.completedAt), revision: slot.revision })}>
              {slot.completedAt ? "Completed · Edit reflection" : "Complete activity"}
            </button>}
            {linkId === slot.id && !slot.budget && <LinkSlotBudget key={slot.id} slot={slot} onClose={() => {
              setLinkId(""); setVersion(value => value + 1);
            }} onSaved={() => {
              setLinkId(""); setNotice("Budget commitment saved."); setVersion(value => value + 1);
            }} />}
            </>}
            {connectionLost && !slot.completedAt && reflection?.id !== slot.id && Date.parse(slot.startsAt) <= Date.now() &&
              !pendingUpdate &&
              <button type="button" className="btn-secondary" disabled={busy}
                onClick={() => queueSlotAction(slot.id, "complete", slot.revision)}>Queue completion</button>}
            {!slot.completedAt && !pendingUpdate &&
              (cancelId === slot.id ? <>
                <button type="button" className="btn-secondary" disabled={busy} onClick={() => queueSlotAction(slot.id, "cancel", slot.revision)}>Confirm cancellation</button>
                <button type="button" className="btn-secondary" disabled={busy} onClick={() => setCancelId("")}>Back</button>
              </> : <button type="button" className="btn-secondary" disabled={busy} onClick={() => setCancelId(slot.id)}>
                {connectionLost ? "Queue cancellation" : "Cancel activity"}
              </button>)}
          </li>;
        })}
      </ul>
      {slotEdit && <PlannerSlotEditor key={slotEdit.slot.id + ":" + slotEdit.slot.revision} slot={slotEdit.slot}
        busy={busy} onSave={schedule => void saveSlotEdit(schedule)} onClose={() => setSlotEdit(null)} />}
      {reflection && <SlotReflection key={reflection.id} id={reflection.id} subject={subject}
        offline={connectionLost} completed={reflection.completed} revision={reflection.revision}
        onClose={() => setReflection(null)} onSaved={completedAt => {
          setSlots(items => items.map(item => item.id === reflection.id ? { ...item, completedAt } : item));
          setReflection(null); setCancelId(""); setNotice("Completion saved.");
        }} />}
      {!connectionLost && cursor && <button type="button" className="btn-secondary" disabled={busy || loading} onClick={loadMore}>Load more activities</button>}
      {queue.length > 0 && <div className="space-y-2 border-t border-[var(--color-border)] pt-3">
        <h3 className="text-sm font-semibold">Pending synced activities</h3>
        {queue.map((entry, index) => {
          const supported = isValidQueuedPlannerOperation(entry);
          const current = supported && entry.kind === "edit" ? slots.find(slot => slot.id === entry.slotId && !slot.completedAt) : undefined;
          const label = !supported ? "Unsupported or damaged planner update" : entry.kind === "edit" ? "Edit: " + entry.title
            : "slotId" in entry ? (entry.kind === "cancel" ? "Activity cancellation" : "Activity completion") : entry.title;
          const queueMessage = supported ? entry.conflict ?? "Waiting to sync"
            : "This device record cannot be synced. Discard it before making another change.";
          return <div className="flex flex-wrap items-center gap-2 text-sm" key={`${entry.operationId}:${index}`}>
          <span role={supported ? undefined : "alert"}>{label} · {queueMessage}</span>
          {supported && entry.canRevise && entry.kind !== "edit" && <button type="button" disabled={busy} className="btn-secondary" onClick={() => review(entry)}>Revise</button>}
          {supported && entry.conflict && current && !connectionLost && <button type="button" disabled={busy || slotEdit !== null}
            className="btn-secondary" onClick={() => setSlotEdit({ slot: current, rejected: entry })}>Review current activity</button>}
          {(!supported || entry.conflict) && <button type="button" disabled={busy} className="btn-secondary" onClick={() => void discard(entry)}>
            {supported ? "Discard rejected request" : "Discard damaged update"}</button>}
        </div>; })}
        <button type="button" className="btn-secondary" onClick={() => void syncQueue()}>Retry sync</button>
        {confirmQueueClear ? <div>
          <p>This removes pending activity changes for your account from this browser. Synced availability is kept. Changes already sent may be saved.</p>
          <button type="button" className="btn-secondary" disabled={busy}
            onClick={() => void clearBrowserQueue()}>Confirm discard pending changes</button>
          <button type="button" className="btn-secondary" disabled={busy}
            onClick={() => setConfirmQueueClear(false)}>Keep pending changes</button>
        </div> : <button type="button" className="btn-secondary" disabled={busy}
          onClick={() => setConfirmQueueClear(true)}>Discard pending activity changes</button>}
      </div>}
      <PlannerCalendarImport subject={subject} onQueued={() => void syncQueue()} />
      <PlannerSyncDevices subject={subject} onEnrolled={() => void syncQueue()} />
      <form className="space-y-3 border-t border-[var(--color-border)] pt-4" onSubmit={createSlot}>
        <h3 className="text-sm font-semibold">{editing ? "Revise rejected activity" : "Add synced activity"}</h3>
        <fieldset disabled={busy} className="grid gap-2 sm:grid-cols-2">
          {(customActivities.length > 0 || customId) && <label className="text-sm">Private activity
            <select className={field} value={customId} onChange={event => setCustomId(event.target.value)}>
              <option value="">Enter a title</option>
              {customId && !custom && <option value={customId}>Selected activity unavailable</option>}
              {customActivities.map(activity => <option key={activity.id} value={activity.id}>{activity.title}</option>)}
            </select>
          </label>}
          <label className="text-sm">Title<input className={field} required={!customId} disabled={Boolean(customId)} maxLength={160} value={custom?.title ?? title} onChange={e => setTitle(e.target.value)} /></label>
          {!customId && <>
            <label className="text-sm">Private venue latitude (optional)<input className={field} type="number" min={-90} max={90} step="any" value={latitude} onChange={e => setLatitude(e.target.value)} /></label>
            <label className="text-sm">Private venue longitude (optional)<input className={field} type="number" min={-180} max={180} step="any" value={longitude} onChange={e => setLongitude(e.target.value)} /></label>
          </>}
          <label className="text-sm">Date<input className={field} type="date" required value={date} onChange={e => { setDate(e.target.value); setOccurrence(""); }} /></label>
          <label className="text-sm">Start time<input className={field} type="time" required value={time} onChange={e => { setTime(e.target.value); setOccurrence(""); }} /></label>
          <label className="text-sm">Duration (minutes)<input className={field} required type={editing ? "text" : "number"} inputMode="decimal" min={1} max={1440} step={1} value={duration} onChange={e => setDuration(e.target.value)} /></label>
          <label className="text-sm">Timezone (e.g. America/New_York)<input className={field} required maxLength={80} value={timeZone} onChange={e => { setTimeZone(e.target.value); setOccurrence(""); }} /></label>
          <button type="button" className="btn-secondary self-end" onClick={() => {
            setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone); setOccurrence("");
          }}>Use device timezone</button>
          {date && time && matches === null && <p className="text-sm text-[var(--color-text-error)]">Enter a recognized timezone.</p>}
          {date && time && matches?.length === 0 && <p className="text-sm text-[var(--color-text-error)]">This local time does not exist in the selected timezone.</p>}
          {matches && matches.length > 1 && <label className="text-sm">This local time repeats. Choose an occurrence.
            <select className={field} required value={occurrence} onChange={e => setOccurrence(e.target.value)}>
              <option value="">Choose an occurrence</option>
              {matches.map(value => <option key={value} value={value}>{value.replace("T", " ").replace(".000Z", " UTC")}</option>)}
            </select>
          </label>}
        </fieldset>
        <button type="submit" className="btn-primary" disabled={busy}>{busy ? "Saving…" : editing ? "Queue revised activity" : "Save synced activity"}</button>
        {editing && <button type="button" disabled={busy} className="btn-secondary ml-2" onClick={() => {
          setEditing(null); setTitle(""); setCustomId(""); setOccurrence(""); setLatitude(""); setLongitude("");
        }}>Stop revising</button>}
      </form>
    </section>
  );
}
