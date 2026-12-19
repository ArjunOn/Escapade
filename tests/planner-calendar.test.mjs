import assert from 'node:assert/strict';
import test from 'node:test';
import { calendarImportOperationId, parsePlannerCalendar } from '../src/lib/planner-calendar-import.ts';
import { renderPlannerBusyCalendar, renderPlannerCalendar } from '../src/lib/planner-calendar.ts';

test('calendar export escapes event text, folds UTF-8 and preserves stable event identifiers', () => {
  const title = '🎨'.repeat(40) + '\\,;\r\nATTENDEE:synthetic';
  const slot = { id: 'slot-a', title, startsAt: new Date('2026-11-01T06:30:00.100Z'),
    endsAt: new Date('2026-11-01T06:30:00.200Z') };
  const calendar = renderPlannerCalendar([slot], new Date('2026-10-31T23:00:00Z'));
  const unfold = text => text.replace(/\r\n /g, '');
  assert.ok(calendar.endsWith('END:VCALENDAR\r\n'));
  assert.ok(calendar.split('\r\n').every(line => Buffer.byteLength(line) <= 75 && !line.includes('\n')));
  const plain = unfold(calendar);
  assert.match(plain, /DTSTART:20261101T063000Z\r\nDTEND:20261101T063001Z/);
  assert.ok(plain.includes('SUMMARY:' + '🎨'.repeat(40) + '\\\\\\,\\;\\nATTENDEE:synthetic\r\n'));
  assert.equal(plain.includes('\r\nATTENDEE:'), false);
  const uid = plain.match(/^UID:.+$/m)?.[0];
  assert.match(uid, /^UID:[a-f0-9]{64}@escapade\.invalid$/);
  assert.ok(unfold(renderPlannerCalendar([{ ...slot, title: 'Renamed' }], new Date())).includes(uid));
});

test('calendar round trip keeps absolute times through the fall-back hour and yields a stable import key', async () => {
  const slot = { id: 'fall-back-slot', title: 'Gallery, after dark',
    startsAt: new Date('2026-11-01T05:30:00Z'), endsAt: new Date('2026-11-01T06:30:00Z') };
  const { events: [imported], skipped } = parsePlannerCalendar(renderPlannerCalendar([slot], new Date('2026-10-01')));
  const { events: [reexported] } = parsePlannerCalendar(renderPlannerCalendar([slot], new Date('2026-10-02')));
  assert.equal(skipped, 0);
  assert.equal(imported.title, slot.title);
  assert.equal(imported.startsAt, slot.startsAt.toISOString());
  assert.equal(imported.endsAt, slot.endsAt.toISOString());
  assert.equal(await calendarImportOperationId(imported), await calendarImportOperationId(reexported));
});

test('busy exports clip to the requested range and merge adjacent slots without title or identifier disclosure', () => {
  const slots = [
    { id: 'private-a', title: 'Confidential first event', startsAt: new Date('2026-11-01T05:15:00Z'), endsAt: new Date('2026-11-01T05:45:00Z') },
    { id: 'private-b', title: 'Confidential second event', startsAt: new Date('2026-11-01T05:45:00Z'), endsAt: new Date('2026-11-01T06:45:00Z') },
  ];
  const now = new Date('2026-10-31T23:00:00Z');
  const range = { from: new Date('2026-11-01T05:30:00Z'), to: new Date('2026-11-01T06:30:00Z') };
  const busy = renderPlannerBusyCalendar(slots, range, now);
  assert.doesNotMatch(busy, /Confidential|private-[ab]/);
  const named = parsePlannerCalendar(renderPlannerCalendar(slots, now)).events;
  const { events: [event], skipped } = parsePlannerCalendar(busy);
  assert.equal(skipped, 0);
  assert.equal(event.startsAt, range.from.toISOString());
  assert.equal(event.endsAt, range.to.toISOString());
  assert.equal(event.title, 'Busy');
  assert.ok(named.every(slot => slot.uid !== event.uid));
  assert.equal(renderPlannerBusyCalendar(slots, { from: range.to, to: range.to }, now), null);
});

test('opted-in calendar reminders cover only incomplete activities with future triggers', () => {
  const now = new Date('2026-10-01T12:00:00Z');
  const rows = [
    { id: 'future', title: 'Future activity', offset: 60 },
    { id: 'completed', title: 'Completed activity', offset: 80, completedAt: now },
    { id: 'triggered', title: 'Trigger has passed', offset: 5 },
    { id: 'past', title: 'Past activity', offset: -60 },
  ].map(({ offset, ...row }) => ({
    ...row, startsAt: new Date(+now + offset * 60_000), endsAt: new Date(+now + (offset + 5) * 60_000),
  }));
  const calendar = renderPlannerCalendar(rows, now, 15);
  assert.equal(calendar.match(/BEGIN:VALARM/g)?.length, 1);
  assert.match(calendar, /SUMMARY:Future activity\r\nCLASS:PRIVATE\r\nBEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:-PT15M\r\nDESCRIPTION:Escapade activity reminder\r\nEND:VALARM\r\nEND:VEVENT/);
  assert.doesNotMatch(renderPlannerCalendar(rows, now), /VALARM/);
  assert.deepEqual(parsePlannerCalendar(calendar).events.map(event => event.title).sort(), rows.map(row => row.title).sort());
});
