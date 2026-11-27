import { createHash } from "node:crypto";

type CalendarSlot = { id: string; title: string; startsAt: Date; endsAt: Date };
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

export function renderPlannerCalendar(slots: readonly CalendarSlot[], exportedAt: Date) {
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
      "END:VEVENT",
    );
  }
  return lines.concat("END:VCALENDAR").map(fold).join("\r\n") + "\r\n";
}
