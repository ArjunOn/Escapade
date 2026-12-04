"use client";

import { useRef, useState } from "react";
import { calendarImportOperationId, calendarImportSelectionKey, maxCalendarBytes, parsePlannerCalendar } from "@/lib/planner-calendar-import";
import { storePlannerSlotsIfAbsent } from "@/lib/planner-offline";
import { useBrowserLocales } from "@/lib/browser-locales";

function formatCalendarTime(instant: string, timeZone: string, locales: string[]) {
  return new Date(instant).toLocaleString(locales, {
    timeZone, calendar: "gregory", year: "numeric", month: "short", day: "numeric",
    hour: "numeric", minute: "2-digit", second: "2-digit", timeZoneName: "short",
  });
}

export function PlannerCalendarImport({ subject, onQueued }: { subject: string; onQueued: () => void }) {
  const browserLocales = useBrowserLocales();
  const locales = browserLocales ? browserLocales.split(",") : ["en-US"];
  const [preview, setPreview] = useState<ReturnType<typeof parsePlannerCalendar>>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const previewRequest = useRef(0);

  async function readFile(file?: File) {
    const request = ++previewRequest.current;
    setPreview(null); setSelected([]); setNotice(""); setError("");
    if (!file) return;
    try {
      const timeZone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
      const parsed = file.size <= maxCalendarBytes ? parsePlannerCalendar(await file.text(), timeZone) : null;
      if (request !== previewRequest.current) return;
      if (!parsed) { setError("Choose a valid .ics file up to 256 KiB with up to 100 events. If it contains many recurring events, try exporting a shorter date range."); return; }
      setPreview(parsed);
    } catch {
      if (request === previewRequest.current) setError("Could not read the calendar file.");
    }
  }

  async function queueSelection() {
    if (busy || !preview || !selected.length) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const entries = await Promise.all(preview.events.filter(event => selected.includes(calendarImportSelectionKey(event))).map(async event => ({
        subject, operationId: await calendarImportOperationId(event), title: event.title,
        startsAt: event.startsAt, endsAt: event.endsAt, timeZone: event.timeZone,
      })));
      const added = await storePlannerSlotsIfAbsent(entries);
      setSelected([]);
      setNotice(added ? `${added} calendar ${added === 1 ? "event" : "events"} queued for sync.` : "These events are already queued.");
      onQueued();
    } catch {
      setError("Could not queue the selected events on this device.");
    } finally { setBusy(false); }
  }

  return <details className="space-y-2 border-t border-[var(--color-border)] pt-3 text-sm">
    <summary className="cursor-pointer font-medium">Import calendar file</summary>
    <p>All-day events and times without a time zone use this browser’s time zone. Review the preview before saving.</p>
    <label className="block">Choose an .ics file to preview
      <input className="block w-full" type="file" accept=".ics,text/calendar" disabled={busy}
        onChange={event => void readFile(event.target.files?.[0])} />
    </label>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {preview && <>
      {preview.skipped > 0 && <p role="status">{preview.skipped} unsupported, invalid, or duplicate events skipped.</p>}
      {preview.events.length === 0 ? <p>No supported events found.</p> : <>
        <fieldset disabled={busy} className="max-h-48 space-y-2 overflow-y-auto">
          <legend>Events to import</legend>
          {preview.events.map(event => {
            const key = calendarImportSelectionKey(event);
            return <label key={key} className="flex items-start gap-2">
              <input type="checkbox" checked={selected.includes(key)} onChange={change => {
                const checked = change.target.checked;
                setSelected(ids => checked ? [...ids, key] : ids.filter(id => id !== key));
              }} />
              <span>
                {event.title}{event.allDay ? " · All day (" + event.timeZone + ")" : ""}
                {event.floatingTimeZone ? " · Browser time zone (" + event.floatingTimeZone + ")" : ""}
                <span className="block text-[var(--color-text-secondary)]">
                  <time dateTime={event.startsAt}>{formatCalendarTime(event.startsAt, event.timeZone, locales)}</time>
                  {" to "}
                  <time dateTime={event.endsAt}>{formatCalendarTime(event.endsAt, event.timeZone, locales)}</time>
                </span>
              </span>
            </label>;
          })}
        </fieldset>
        <button type="button" className="btn-secondary" disabled={busy || !selected.length}
          onClick={() => void queueSelection()}>Import selected events</button>
      </>}
    </>}
  </details>;
}
