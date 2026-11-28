import assert from 'node:assert/strict';
import test from 'node:test';
import { calendarImportOperationId, parsePlannerCalendar } from '../src/lib/planner-calendar-import.ts';
import { renderPlannerCalendar } from '../src/lib/planner-calendar.ts';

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
