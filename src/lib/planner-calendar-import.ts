import { localSlotInstants } from "./planner-timezone.ts";

export const maxCalendarBytes = 256 * 1024;
const maxRecurrenceWork = 2048;
type CalendarEvent = {
  uid: string; title: string; startsAt: string; endsAt: string; timeZone: string;
  allDay?: true; floatingTimeZone?: string;
  occurrence?: string;
};
type Property = { value: string; parameters: string };
type RecurrenceOverride = { properties: Map<string, Property>; unsupported: boolean };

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
  if (properties.get("STATUS")?.value.toUpperCase() === "CANCELLED") return null;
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

const weekDays = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

function weeklyOffsets(wallDate: string, byDay?: string, weekStart = "MO") {
  const baseDay = new Date(wallDate).getUTCDay();
  const startOfWeek = weekDays.indexOf(weekStart);
  const weekdays = byDay ? byDay.split(",").map(day => weekDays.indexOf(day)) : [baseDay];
  if (startOfWeek < 0 || weekdays.some(day => day < 0) || !weekdays.includes(baseDay)) return null;
  const relative = (day: number) => (day - startOfWeek + 7) % 7;
  const baseOffset = relative(baseDay);
  return [...new Set(weekdays.map(day => relative(day) - baseOffset))].sort((a, b) => a - b);
}

type MonthlyWeekday = { weekday: number; ordinal: number };
type MonthFilters = { monthDays: number[] | null; weekdays: MonthlyWeekday[] };

function monthStart(wallDate: string, offset: number) {
  const month = new Date(wallDate.slice(0, 7) + "-01");
  month.setUTCMonth(month.getUTCMonth() + offset);
  return Number.isFinite(+month) && month.getUTCFullYear() <= 9999 ? month : null;
}

function monthDates(wallDate: string, offset: number, { monthDays, weekdays }: MonthFilters): string[] | null {
  const month = monthStart(wallDate, offset);
  if (!month) return null;
  const end = new Date(month);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  const lastDay = end.getUTCDate();
  const prefix = month.toISOString().slice(0, 7);
  const selectedDays = monthDays ? new Set(monthDays.map(day => day > 0 ? day : lastDay + day + 1)) : null;
  const matchingDays = Array.from({ length: lastDay }, (_, index) => index + 1)
    .filter(day => (!selectedDays || selectedDays.has(day)) && (!weekdays.length || weekdays.some(({ weekday, ordinal }) =>
      (month.getUTCDay() + day - 1) % 7 === weekday &&
      (ordinal === 0 || ordinal === Math.ceil(day / 7) || ordinal === -Math.ceil((lastDay - day + 1) / 7)))));
  return matchingDays.map(day => prefix + "-" + String(day).padStart(2, "0"));
}

function selectPositions(dates: string[], positions?: number[]) {
  if (!positions) return dates;
  const indexes = new Set(positions.map(position => position > 0 ? position - 1 : dates.length + position));
  return dates.filter((_, index) => indexes.has(index));
}

function ruleDates(
  rule: Property, start: Property, resolve: (property: Property) => string | null | undefined,
  spendWork: (amount: number) => boolean,
): Property[] | null {
  if (rule.parameters) return null;
  const fields = new Map<string, string>();
  for (const field of rule.value.toUpperCase().split(";")) {
    const match = /^(FREQ|INTERVAL|COUNT|UNTIL|BYDAY|WKST|BYMONTHDAY|BYSETPOS|BYMONTH)=([A-Z0-9,+-]+)$/.exec(field);
    if (!match || fields.has(match[1])) return null;
    fields.set(match[1], match[2]);
  }
  const frequency = fields.get("FREQ");
  const interval = fields.get("INTERVAL") ?? "1";
  const count = fields.get("COUNT");
  const until = fields.get("UNTIL");
  const byDay = fields.get("BYDAY");
  const weekStart = fields.get("WKST");
  if (!frequency || !["DAILY", "WEEKLY", "MONTHLY", "YEARLY"].includes(frequency) || !/^[1-9]\d{0,5}$/.test(interval) ||
      (count ? Boolean(until) || !/^[1-9]\d{0,2}$/.test(count) || Number(count) > 100 : !until)) return null;
  if (frequency !== "WEEKLY" && weekStart) return null;

  const first = resolve(start);
  const dateOnly = start.parameters.toUpperCase() === ";VALUE=DATE";
  const zoned = start.value.endsWith("Z") || /;TZID=/i.test(start.parameters);
  if (until && (dateOnly ? !/^\d{8}$/.test(until) : until.endsWith("Z") !== zoned)) return null;
  const untilParameters = until?.endsWith("Z") ? "" : start.parameters;
  const last = until ? resolve({ parameters: untilParameters, value: until }) : undefined;
  if (!first || (until && (!last || last < first))) return null;
  const wallDate = start.value.slice(0, 8).replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");
  const startMonth = Number(wallDate.slice(5, 7));
  const monthFields = fields.get("BYMONTH")?.split(",");
  if (monthFields?.some(month => !/^(?:[1-9]|1[0-2])$/.test(month))) return null;
  const months = monthFields ? [...new Set(monthFields.map(Number))].sort((a, b) => a - b) : [startMonth];
  const selectedMonths = new Set(months);
  if (!selectedMonths.has(startMonth)) return null;
  const filterMonths = Boolean(monthFields) && frequency !== "YEARLY";
  const usesMonthFilters = frequency === "MONTHLY" || (frequency === "YEARLY" && Boolean(monthFields));
  if (byDay && frequency !== "DAILY" && frequency !== "WEEKLY" && !usesMonthFilters) return null;
  const dailyWeekdays = frequency === "DAILY" && byDay
    ? new Set(byDay.split(",").map(day => weekDays.indexOf(day))) : null;
  if (dailyWeekdays && (dailyWeekdays.has(-1) || !dailyWeekdays.has(new Date(wallDate).getUTCDay()))) return null;
  const monthDayRule = fields.get("BYMONTHDAY");
  const positionFields = fields.get("BYSETPOS")?.split(",");
  if (monthDayRule && !usesMonthFilters) return null;
  const weekly = frequency === "WEEKLY";
  if (positionFields && ((!usesMonthFilters && !weekly) || (!monthFields && !monthDayRule && !byDay) ||
      positionFields.some(value => !/^[+-]?[1-9]\d{0,2}$/.test(value) || Math.abs(Number(value)) > 366))) return null;
  const dayFields = monthDayRule?.split(",");
  if (dayFields?.some(day => !/^[+-]?(?:[1-9]|[12]\d|3[01])$/.test(day))) return null;
  const monthlyWeekdays: MonthlyWeekday[] = [];
  if (usesMonthFilters && byDay) {
    for (const token of byDay.split(",")) {
      const match = /^([+-]?[1-5])?(SU|MO|TU|WE|TH|FR|SA)$/.exec(token);
      if (!match) return null;
      monthlyWeekdays.push({ weekday: weekDays.indexOf(match[2]), ordinal: Number(match[1] ?? 0) });
    }
  }
  const monthDays = dayFields?.map(Number) ?? (monthlyWeekdays.length ? null : [new Date(wallDate).getUTCDate()]);
  const monthFilters = { monthDays, weekdays: monthlyWeekdays };
  const positions = positionFields?.map(Number);
  const candidateAt = (date: string) => ({ ...start, value: date.replace(/-/g, "") + start.value.slice(8) });
  const resolvedPositions = new Map<string, string>();
  const positionKey = (date: string) => {
    const key = resolve(candidateAt(date));
    if (key) resolvedPositions.set(date, key);
    return Boolean(key);
  };
  const periodDates = (step: number) => {
    const offsets = frequency === "YEARLY" ? months.map(month => step * 12 + month - startMonth) : [step];
    if (!spendWork(offsets.length)) return null;
    const candidates: string[] = [];
    for (const month of offsets) {
      const dates = monthDates(wallDate, month, monthFilters);
      if (!dates || !spendWork(dates.length)) return null;
      candidates.push(...dates);
    }
    return positions ? selectPositions(candidates.filter(positionKey), positions) : candidates;
  };
  const monthBased = frequency === "MONTHLY" || frequency === "YEARLY";
  const weekOffsets = weekly ? weeklyOffsets(wallDate, byDay, weekStart) : null;
  if (weekly && !weekOffsets) return null;
  const weekPositionDates = (dates: (string | null)[]) => selectPositions(dates.filter((date): date is string =>
    Boolean(date && (!filterMonths || selectedMonths.has(Number(date.slice(5, 7)))) && positionKey(date))), positions);
  if ((monthDayRule || monthlyWeekdays.length || (positions && monthBased)) && !periodDates(0)?.includes(wallDate)) return null;
  if (weekOffsets && positions && !weekPositionDates(weekOffsets.map(day => shiftCalendarDate(wallDate, day))).includes(wallDate)) return null;
  const dates: Property[] = [];
  // A local calendar date can be one day ahead of its UTC instant.
  const cutoffDate = last?.slice(0, 10);
  const lastPossibleDate = cutoffDate && !dateOnly && !start.value.endsWith("Z")
    ? shiftCalendarDate(cutoffDate, 1) : cutoffDate;
  const limit = count ? Number(count) : 101;
  for (let index = 0; dates.length + 1 < limit; index++) {
    const step = index * Number(interval);
    if (lastPossibleDate && monthBased) {
      const firstMonth = frequency === "YEARLY" ? step * 12 + months[0] - startMonth : step;
      const earliest = monthStart(wallDate, firstMonth)?.toISOString().slice(0, 10);
      if (!earliest || earliest > lastPossibleDate) return dates;
    }
    const days = monthBased ? periodDates(step) : weekOffsets
      ? weekOffsets.map(day => shiftCalendarDate(wallDate, step * 7 + day))
      : [shiftCalendarDate(wallDate, step)];
    if (!days) return last ? dates : null;
    if (!monthBased && !spendWork(1 + days.length)) return null;
    if (weekOffsets && positions && !days.some(Boolean)) return last ? dates : null;
    if (!monthBased && lastPossibleDate && days[0] && days[0] > lastPossibleDate) return dates;
    for (const date of weekOffsets && positions ? weekPositionDates(days) : days) {
      if (!date) return last ? dates : null;
      if (date <= wallDate) continue;
      const matchesMonth = !filterMonths || selectedMonths.has(Number(date.slice(5, 7)));
      const matchesWeekday = !dailyWeekdays || dailyWeekdays.has(new Date(date).getUTCDay());
      if (!last && (!matchesMonth || !matchesWeekday)) continue;
      const candidate = candidateAt(date);
      const key = positions ? resolvedPositions.get(date) : resolve(candidate);
      // An ambiguous or missing local start does not consume an occurrence.
      if (!key) continue;
      if (last && key > last) return dates;
      if (!matchesMonth || !matchesWeekday) continue;
      if (dates.length === 99) return null;
      dates.push(candidate);
      if (dates.length + 1 === limit) return dates;
    }
  }
  return dates;
}

function calendarOccurrences(
  properties: Map<string, Property>, extraDates: Property[], excludedDates: Property[],
  overrides: RecurrenceOverride[], spendWork: (amount: number) => boolean, browserTimeZone?: string,
) {
  const base = readEvent(properties, browserTimeZone);
  if (!base) return null;
  const rule = properties.get("RRULE");
  if (!rule && !extraDates.length && !excludedDates.length) return overrides.length ? null : [base];
  const startProperty = properties.get("DTSTART")!;
  const key = (property: Property) => base.allDay ? calendarDate(property) : instant(property, browserTimeZone)?.iso;
  if (!spendWork(extraDates.length + excludedDates.length + overrides.length)) return null;
  const generated = rule ? ruleDates(rule, startProperty, key, spendWork) : [];
  if (!generated) return null;
  const baseKey = key(startProperty)!;
  const exclusions = new Set<string>();
  const occurrences = new Map<string, CalendarEvent>([[baseKey, base]]);
  for (const property of excludedDates) {
    const excluded = key(property);
    if (!excluded) return null;
    exclusions.add(excluded);
  }
  const explicitEnd = properties.get("DTEND");
  const periodParameter = /;VALUE=PERIOD(?=;|$)/i;
  const repeatPeriods = extraDates.filter(property => periodParameter.test(property.parameters));
  for (const property of [...generated, ...extraDates.filter(property => !periodParameter.test(property.parameters))]) {
    const occurrence = key(property);
    if (!occurrence) return null;
    if (occurrences.has(occurrence)) continue;
    const instance = new Map(properties).set("DTSTART", property);
    if (base.allDay && explicitEnd) {
      const days = (Date.parse(calendarDate(explicitEnd)!) - Date.parse(baseKey)) / 86_400_000;
      const end = shiftCalendarDate(occurrence, days);
      if (!end) return null;
      instance.set("DTEND", { parameters: ";VALUE=DATE", value: end.replace(/-/g, "") });
    } else if (explicitEnd) {
      const end = new Date(Date.parse(occurrence) + Date.parse(base.endsAt) - Date.parse(base.startsAt));
      if (!Number.isFinite(+end) || end.getUTCFullYear() > 9999) return null;
      instance.set("DTEND", { parameters: "", value: end.toISOString().replace(/[-:]/g, "").replace(".000", "") });
    }
    const event = readEvent(instance, browserTimeZone);
    if (!event) return null;
    const floatingStart = !base.allDay && instant(property, browserTimeZone)?.floating;
    occurrences.set(occurrence, { ...event, occurrence: floatingStart ? property.value : occurrence });
  }
  const periodEnds = new Map<string, string>();
  for (const property of repeatPeriods) {
    const [startValue, endValue, extra] = property.value.split("/");
    if (base.allDay || !startValue || !endValue || extra !== undefined) return null;
    const parameters = property.parameters.replace(periodParameter, "");
    const periodStart = { parameters, value: startValue };
    const start = instant(periodStart, browserTimeZone);
    if (!start) return null;
    const endsAt = /^\+?P/i.test(endValue)
      ? timedDurationEnd(start, periodStart, { parameters: "", value: endValue })
      : instant({ parameters, value: endValue }, browserTimeZone)?.iso;
    if (!endsAt || endsAt <= start.iso) return null;
    const previousEnd = periodEnds.get(start.iso);
    if (previousEnd && previousEnd !== endsAt) return null;
    periodEnds.set(start.iso, endsAt);
    const previous = occurrences.get(start.iso);
    occurrences.set(start.iso, previous ? { ...previous, endsAt } : {
      uid: base.uid, title: base.title, startsAt: start.iso, endsAt, timeZone: start.timeZone,
      occurrence: start.floating ? startValue : start.iso,
      ...(start.floating && { floatingTimeZone: browserTimeZone }),
    });
  }
  const replacements = new Map<string, { replacement: Map<string, Property>; range: boolean }>();
  for (const { properties: replacement, unsupported } of overrides) {
    const recurrenceId = replacement.get("RECURRENCE-ID")!;
    const ranges = recurrenceId.parameters.match(/;RANGE=[^;]*/gi) ?? [];
    if (ranges.length > 1 || (ranges.length && !/^;RANGE=THISANDFUTURE$/i.test(ranges[0]))) return null;
    const range = ranges.length === 1;
    const occurrence = key({ ...recurrenceId, parameters: recurrenceId.parameters.replace(/;RANGE=THISANDFUTURE(?=;|$)/i, "") });
    if (!occurrence) return null;
    if (!range && exclusions.has(occurrence) && occurrences.has(occurrence)) continue;
    if (unsupported || !occurrences.has(occurrence) || replacements.has(occurrence)) return null;
    replacements.set(occurrence, { replacement, range });
  }
  let activeRange: ((occurrence: string, original: CalendarEvent) => CalendarEvent | null) | null | undefined;
  for (const occurrence of [...occurrences.keys()].sort()) {
    const original = occurrences.get(occurrence)!;
    const override = replacements.get(occurrence);
    if (!override) {
      if (activeRange === undefined || exclusions.has(occurrence)) continue;
      if (activeRange === null) {
        occurrences.delete(occurrence);
        continue;
      }
      const event = activeRange(occurrence, original);
      if (!event) return null;
      occurrences.set(occurrence, event);
      continue;
    }
    const { replacement, range } = override;
    if (replacement.get("STATUS")?.value.toUpperCase() === "CANCELLED") {
      if (range) activeRange = null;
      occurrences.delete(occurrence);
      continue;
    }
    if (!replacement.has("SUMMARY")) replacement.set("SUMMARY", properties.get("SUMMARY")!);
    const event = readEvent(replacement, browserTimeZone);
    if (!event || event.allDay !== base.allDay) return null;
    occurrences.set(occurrence, { ...event, occurrence: original.occurrence });
    if (!range) continue;
    if (event.allDay) {
      const replacementDate = calendarDate(replacement.get("DTSTART"))!;
      const offset = (Date.parse(replacementDate) - Date.parse(occurrence)) / 86_400_000;
      activeRange = (next, original) => {
        const date = shiftCalendarDate(next, offset);
        if (!date) return null;
        const end = replacement.get("DTEND");
        const nextEnd = end && shiftCalendarDate(date, (Date.parse(calendarDate(end)!) - Date.parse(replacementDate)) / 86_400_000);
        if (end && !nextEnd) return null;
        const interval = allDayInterval(date, nextEnd ? { parameters: ";VALUE=DATE", value: nextEnd.replace(/-/g, "") } : undefined,
          replacement.get("DURATION"), event.timeZone);
        return interval && { ...original, ...interval };
      };
    } else {
      const offset = Date.parse(event.startsAt) - Date.parse(original.startsAt);
      const duration = Date.parse(event.endsAt) - Date.parse(event.startsAt);
      activeRange = (_next, original) => {
        const start = new Date(Date.parse(original.startsAt) + offset);
        const end = new Date(+start + duration);
        if (!Number.isFinite(+end) || start.getUTCFullYear() < 0 || end.getUTCFullYear() > 9999) return null;
        return { ...original, startsAt: start.toISOString(), endsAt: end.toISOString() };
      };
    }
  }
  return [...occurrences].filter(([occurrence]) => !exclusions.has(occurrence)).map(([, event]) => event);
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
  let extraDates: Property[] = [];
  let excludedDates: Property[] = [];
  const components: (RecurrenceOverride & { extraDates: Property[]; excludedDates: Property[] })[] = [];
  const overrides = new Map<string, RecurrenceOverride[]>();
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
      if (stack.length === 2 && type === "VEVENT") {
        properties = new Map(); extraDates = []; excludedDates = []; duplicate = false;
      }
    } else if (name === "END") {
      if (parameters || stack.pop() !== value.toUpperCase()) return null;
      if (!stack.length) closed = true;
      if (stack.length === 1 && value.toUpperCase() === "VEVENT") {
        if (components.length >= 100) return null;
        components.push({ properties, extraDates, excludedDates, unsupported: duplicate });
      }
    } else if (stack.length === 2 && stack[1] === "VEVENT" && tracked.has(name)) {
      if (name === "RDATE" || name === "EXDATE") {
        const target = name === "RDATE" ? extraDates : excludedDates;
        for (const date of value.split(",")) {
          if (target.length >= 100) return null;
          target.push({ parameters, value: date });
        }
      } else {
        if (properties.has(name)) duplicate = true;
        properties.set(name, { parameters, value });
      }
    } else if (stack.length === 1 && name === "METHOD" && value.toUpperCase() === "CANCEL") {
      cancelled = true;
    }
  }
  if (!closed || cancelled) return null;
  for (const component of components) {
    if (!component.properties.has("RECURRENCE-ID")) continue;
    const uid = component.properties.get("UID")?.value.trim() ?? "";
    const entries = overrides.get(uid) ?? [];
    entries.push({ properties: component.properties, unsupported: component.unsupported ||
      component.properties.has("RRULE") || Boolean(component.extraDates.length || component.excludedDates.length) });
    overrides.set(uid, entries);
  }
  let remainingWork = maxRecurrenceWork;
  const spendWork = (amount: number) => (remainingWork -= amount) >= 0;
  for (const component of components) {
    if (component.properties.has("RECURRENCE-ID")) continue;
    const uid = component.properties.get("UID")?.value.trim();
    const parsed = component.unsupported || !uid || seen.has(uid) ? null
      : calendarOccurrences(component.properties, component.extraDates, component.excludedDates,
        overrides.get(uid) ?? [], spendWork, browserTimeZone);
    if (remainingWork < 0) return null;
    if (uid && parsed) seen.add(uid);
    if (parsed?.length) events.push(...parsed);
    else skipped++;
    if (events.length + skipped > 100) return null;
  }
  for (const [uid, entries] of overrides) if (!seen.has(uid)) skipped += entries.length;
  return events.length + skipped <= 100 ? { events, skipped } : null;
}

export function calendarImportSelectionKey(event: CalendarEvent) {
  return JSON.stringify([event.uid, event.occurrence]);
}

export async function calendarImportOperationId(event: CalendarEvent) {
  const bytes = new TextEncoder().encode(event.occurrence ? "\u0000" + calendarImportSelectionKey(event) : event.uid);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return "calendar_" + Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}
