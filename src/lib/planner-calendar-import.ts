import { localSlotInstants } from "./planner-timezone.ts";

export const maxCalendarBytes = 256 * 1024;
type CalendarEvent = {
  uid: string; title: string; startsAt: string; endsAt: string; timeZone: string;
  allDay?: true; floatingTimeZone?: string;
};
type Property = { value: string; parameters: string };

function instant(property?: Property, browserTimeZone?: string) {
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
    return Number.isFinite(+value) && value.toISOString() === iso ? { iso, timeZone: "UTC", floating: false } : null;
  }
  const zone = /^;TZID=(?:([A-Za-z][A-Za-z0-9_+/-]{0,79})|"([A-Za-z][A-Za-z0-9_+/-]{0,79})")$/i.exec(parameters);
  const floating = !parameters;
  const requestedZone = floating ? browserTimeZone : zone?.[1] ?? zone?.[2];
  if (utc || !requestedZone) return null;
  try {
    const timeZone = new Intl.DateTimeFormat("en", { timeZone: requestedZone }).resolvedOptions().timeZone;
    const matches = localSlotInstants(date, time, timeZone);
    return matches.length === 1
      ? { iso: new Date(Date.parse(matches[0]) + Number(second) * 1000).toISOString(), timeZone, floating }
      : null;
  } catch {
    return null;
  }
}

function parseDuration(duration: Property) {
  if (duration.parameters) return null;
  const parts = /^\+?P(?:(\d+)W|(?:(\d+)D)?(T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?)$/i.exec(duration.value);
  if (!parts) return null;
  const [, weeks = "0", days = "0", time, hours = "0", minutes = "0", seconds = "0"] = parts;
  const calendarDays = Number(weeks) * 7 + Number(days);
  const milliseconds = (Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds)) * 1000;
  if (time?.length === 1 || !Number.isSafeInteger(calendarDays) || !Number.isSafeInteger(milliseconds) ||
      (calendarDays === 0 && milliseconds === 0)) return null;
  return { calendarDays, milliseconds, hasTime: Boolean(time) };
}

function shiftCalendarDate(date: string, days: number): string | null {
  const shifted = new Date(Date.parse(date) + days * 86_400_000);
  return Number.isFinite(+shifted) && shifted.getUTCFullYear() <= 9999 ? shifted.toISOString().slice(0, 10) : null;
}

function timedDurationEnd(start: NonNullable<ReturnType<typeof instant>>, property: Property, duration: Property) {
  const amount = parseDuration(duration);
  if (!amount) return null;
  let base = start.iso;
  if (amount.calendarDays) {
    const wallDate = property.value.slice(0, 8).replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");
    const date = shiftCalendarDate(wallDate, amount.calendarDays);
    if (!date) return null;
    const shifted = instant({ ...property, value: date.replace(/-/g, "") + property.value.slice(8) }, start.timeZone);
    if (!shifted) return null;
    base = shifted.iso;
  }
  const end = new Date(Date.parse(base) + amount.milliseconds);
  return Number.isFinite(+end) && end.getUTCFullYear() <= 9999 ? end.toISOString() : null;
}

function calendarDate(property?: Property): string | null {
  if (!property || property.parameters.toUpperCase() !== ";VALUE=DATE") return null;
  const parts = /^(\d{4})(\d{2})(\d{2})$/.exec(property.value);
  if (!parts) return null;
  const date = parts.slice(1).join("-");
  const parsed = new Date(date);
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === date ? date : null;
}

function allDayInterval(start: string, end: Property | undefined, duration: Property | undefined, timeZone: string) {
  const amount = duration ? parseDuration(duration) : null;
  if (duration && (!amount || amount.hasTime)) return null;
  const nextDay = end ? calendarDate(end) : shiftCalendarDate(start, amount?.calendarDays ?? 1);
  if (!nextDay || nextDay <= start) return null;
  const starts = localSlotInstants(start, "00:00", timeZone);
  const ends = localSlotInstants(nextDay, "00:00", timeZone);
  return starts.length === 1 && ends.length === 1 && starts[0] < ends[0]
    ? { startsAt: starts[0], endsAt: ends[0], timeZone, allDay: true as const } : null;
}

function readEvent(properties: Map<string, Property>, browserTimeZone?: string): CalendarEvent | null {
  if (["RRULE", "RDATE", "EXDATE", "RECURRENCE-ID"].some(key => properties.has(key)) ||
    properties.get("STATUS")?.value.toUpperCase() === "CANCELLED") return null;
  const startProperty = properties.get("DTSTART");
  const endProperty = properties.get("DTEND");
  const start = instant(startProperty, browserTimeZone);
  const duration = properties.get("DURATION");
  if (duration && endProperty) return null;
  const uid = properties.get("UID")?.value.trim();
  const title = properties.get("SUMMARY")?.value.replace(/\\([nN,;\\])/g, (_, escaped: string) =>
    escaped.toLowerCase() === "n" ? " " : escaped).trim();
  if (!uid || uid.length > 512 || !title || title.length > 160 ||
    /[\u0000-\u001f\u007f]/.test(title + uid)) return null;
  const date = calendarDate(startProperty);
  if (date && browserTimeZone) {
    const interval = allDayInterval(date, endProperty, duration, browserTimeZone);
    return interval ? { uid, title, ...interval } : null;
  }
  const end = instant(endProperty, browserTimeZone);
  const endsAt = duration && start && startProperty ? timedDurationEnd(start, startProperty, duration) : end?.iso;
  if (!start || !endsAt || start.iso >= endsAt) return null;
  return { uid, title, startsAt: start.iso, endsAt, timeZone: start.timeZone,
    ...((start.floating || end?.floating) && { floatingTimeZone: browserTimeZone }) };
}

export function parsePlannerCalendar(source: string, browserTimeZone?: string) {
  if (new TextEncoder().encode(source).length > maxCalendarBytes) return null;
  if (browserTimeZone) {
    try { browserTimeZone = new Intl.DateTimeFormat("en", { timeZone: browserTimeZone }).resolvedOptions().timeZone; }
    catch { return null; }
  }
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
        const event = duplicate ? null : readEvent(properties, browserTimeZone);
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
