import { createHash } from "node:crypto";

type CalendarSlot = { id: string; title: string; startsAt: Date; endsAt: Date; completedAt?: Date | null };
const encoder = new TextEncoder();

function escapeText(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/\r\n|\r|\n/g, "\\n")
    .replace(/[;,]/g, "\\$&").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");
}

function fold(line: string) {
  let result = "";
  let bytes = 0;
  for (const character of line) {
    const size = encoder.encode(character).length;
    if (bytes + size > 75) {
      result += "\r\n ";
      bytes = 1;
    }
    result += character;
    bytes += size;
  }
  return result;
}

function utc(date: Date) {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

export function renderPlannerCalendar(slots: readonly CalendarSlot[], exportedAt: Date, reminderMinutes?: number) {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Escapade//Planner Export//EN", "CALSCALE:GREGORIAN"];
  for (const slot of slots) {
    const uid = createHash("sha256").update(slot.id).digest("hex");
    lines.push(
      "BEGIN:VEVENT",
      "UID:" + uid + "@escapade.invalid",
      "DTSTAMP:" + utc(exportedAt),
      "DTSTART:" + utc(slot.startsAt),
      "DTEND:" + utc(new Date(Math.ceil(slot.endsAt.getTime() / 1000) * 1000)),
      "SUMMARY:" + escapeText(slot.title),
      "CLASS:PRIVATE",
    );
    if (reminderMinutes && !slot.completedAt && +slot.startsAt - reminderMinutes * 60_000 > +exportedAt) {
      lines.push("BEGIN:VALARM", "ACTION:DISPLAY", "TRIGGER:-PT" + reminderMinutes + "M",
        "DESCRIPTION:Escapade activity reminder", "END:VALARM");
    }
    lines.push("END:VEVENT");
  }
  return lines.concat("END:VCALENDAR").map(fold).join("\r\n") + "\r\n";
}

export function renderPlannerBusyCalendar(
  slots: readonly Pick<CalendarSlot, "startsAt" | "endsAt">[],
  range: { from: Date; to: Date }, exportedAt: Date,
) {
  const intervals = slots.map(slot => ({
    start: Math.max(Math.floor(+slot.startsAt / 1000), Math.ceil(+range.from / 1000)),
    end: Math.min(Math.ceil(+slot.endsAt / 1000), Math.floor(+range.to / 1000)),
  })).filter(({ start, end }) => start < end).sort((a, b) => a.start - b.start);
  const merged: typeof intervals = [];
  for (const interval of intervals) {
    const previous = merged.at(-1);
    if (previous && interval.start <= previous.end) {
      previous.end = Math.max(previous.end, interval.end);
    } else {
      merged.push(interval);
    }
  }
  return merged.length ? renderPlannerCalendar(merged.map(({ start, end }) => ({
    id: `busy:${start}:${end}`, title: "Busy", startsAt: new Date(start * 1000), endsAt: new Date(end * 1000),
  })), exportedAt) : null;
}
