import { localSlotInstants } from "./planner-timezone.ts";

export const maxCalendarBytes = 256 * 1024;
type CalendarEvent = { uid: string; title: string; startsAt: string; endsAt: string; timeZone: string };
type Property = { value: string; parameters: string };

function instant(property?: Property) {
  if (!property) return null;
  const parts = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})([0-5]\d)(Z?)$/.exec(property.value);
  if (!parts) return null;
  const [, year, month, day, hour, minute, second, utc] = parts;
  const date = year + "-" + month + "-" + day;
  const time = hour + ":" + minute;
  const parameters = property.parameters.replace(/^;VALUE=DATE-TIME(?=;|$)/i, "");
  if (utc && !parameters) {
    const iso = date + "T" + time + ":" + second + ".000Z";
    const value = new Date(iso);
    return Number.isFinite(+value) && value.toISOString() === iso ? { iso, timeZone: "UTC" } : null;
  }
  const zone = /^;TZID=(?:([A-Za-z][A-Za-z0-9_+/-]{0,79})|"([A-Za-z][A-Za-z0-9_+/-]{0,79})")$/i.exec(parameters);
  if (utc || !zone) return null;
  try {
    const timeZone = new Intl.DateTimeFormat("en", { timeZone: zone[1] ?? zone[2] }).resolvedOptions().timeZone;
    const matches = localSlotInstants(date, time, timeZone);
    return matches.length === 1
      ? { iso: new Date(Date.parse(matches[0]) + Number(second) * 1000).toISOString(), timeZone }
      : null;
  } catch {
    return null;
  }
}

function readEvent(properties: Map<string, Property>): CalendarEvent | null {
  if (["RRULE", "RDATE", "EXDATE", "RECURRENCE-ID", "DURATION"].some(key => properties.has(key)) ||
    properties.get("STATUS")?.value.toUpperCase() === "CANCELLED") return null;
  const start = instant(properties.get("DTSTART"));
  const end = instant(properties.get("DTEND"));
  const uid = properties.get("UID")?.value.trim();
  const title = properties.get("SUMMARY")?.value.replace(/\\([nN,;\\])/g, (_, escaped: string) =>
    escaped.toLowerCase() === "n" ? " " : escaped).trim();
  if (!start || !end || start.iso >= end.iso || !uid || uid.length > 512 || !title || title.length > 160 ||
    /[\u0000-\u001f\u007f]/.test(title + uid)) return null;
  return { uid, title, startsAt: start.iso, endsAt: end.iso, timeZone: start.timeZone };
}

export function parsePlannerCalendar(source: string) {
  if (new TextEncoder().encode(source).length > maxCalendarBytes) return null;
  const stack: string[] = [];
  const seen = new Set<string>();
  const events: CalendarEvent[] = [];
  let properties = new Map<string, Property>();
  let skipped = 0;
  let duplicate = false;
  let closed = false;
  let cancelled = false;
  const tracked = new Set(["UID", "SUMMARY", "DTSTART", "DTEND", "STATUS", "RRULE", "RDATE", "EXDATE", "RECURRENCE-ID", "DURATION"]);
  for (const line of source.replace(/^\uFEFF/, "").replace(/\r?\n[ \t]/g, "").split(/\r?\n/)) {
    if (!line) continue;
    const property = /^([A-Z0-9-]+)([^:]*):(.*)$/i.exec(line);
    if (!property || closed) return null;
    const [, rawName, parameters, value] = property;
    const name = rawName.toUpperCase();
    if (name === "BEGIN") {
      const type = value.toUpperCase();
      if (parameters || (!stack.length && type !== "VCALENDAR") || stack.length >= 8) return null;
      stack.push(type);
      if (stack.length === 2 && type === "VEVENT") { properties = new Map(); duplicate = false; }
    } else if (name === "END") {
      if (parameters || stack.pop() !== value.toUpperCase()) return null;
      if (!stack.length) closed = true;
      if (stack.length === 1 && value.toUpperCase() === "VEVENT") {
        if (events.length + skipped >= 100) return null;
        const event = duplicate ? null : readEvent(properties);
        if (!event || seen.has(event.uid)) skipped++;
        else { seen.add(event.uid); events.push(event); }
      }
    } else if (stack.length === 2 && stack[1] === "VEVENT" && tracked.has(name)) {
      if (properties.has(name)) duplicate = true;
      properties.set(name, { parameters, value });
    } else if (stack.length === 1 && name === "METHOD" && value.toUpperCase() === "CANCEL") {
      cancelled = true;
    }
  }
  return closed && !cancelled ? { events, skipped } : null;
}

export async function calendarImportOperationId(event: CalendarEvent) {
  const bytes = new TextEncoder().encode(event.uid);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return "calendar_" + Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}
