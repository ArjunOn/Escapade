import assert from 'node:assert/strict';
import test from 'node:test';
import { calendarImportOperationId, parsePlannerCalendar } from '../src/lib/planner-calendar-import.ts';

const event = (uid, start, end, extra = []) => ['BEGIN:VEVENT', 'UID:' + uid,
  'SUMMARY:Signed-in \\; calendar', 'DTSTART' + start, 'DTEND' + end, ...extra, 'END:VEVENT'];
const calendar = (...events) => ['BEGIN:VCALENDAR', 'VERSION:2.0', ...events.flat(), 'END:VCALENDAR', ''].join('\r\n');

test('calendar preview resolves UTC and named zones while skipping unsupported events', async () => {
  const utc = event('fixture-a', ':20261101T063000Z', ':20261101T073000Z');
  const zoned = event('fixture-b', ';TZID=America/New_York:20261101T030030', ';TZID=America/New_York:20261101T040000');
  const ambiguous = event('fixture-c', ';TZID=America/New_York:20261101T013000', ';TZID=America/New_York:20261101T020000');
  const recurring = event('fixture-d', ':20261101T063000Z', ':20261101T073000Z', ['RRULE:FREQ=DAILY']);
  const result = parsePlannerCalendar(calendar(utc, zoned, ambiguous, recurring, utc));
  assert.equal(result.skipped, 3);
  assert.deepEqual(result.events.map(row => [row.title, row.startsAt, row.timeZone]), [
    ['Signed-in ; calendar', '2026-11-01T06:30:00.000Z', 'UTC'],
    ['Signed-in ; calendar', '2026-11-01T08:00:30.000Z', 'America/New_York'],
  ]);
  const [first, second] = await Promise.all(result.events.map(calendarImportOperationId));
  assert.notEqual(first, second);
  assert.equal(await calendarImportOperationId({ ...result.events[0], title: 'Edited' }), first);
});

test('calendar preview refuses malformed structure and oversized files', () => {
  assert.equal(parsePlannerCalendar('BEGIN:VCALENDAR\nEND:VEVENT'), null);
  assert.equal(parsePlannerCalendar('x'.repeat(256 * 1024 + 1)), null);
  assert.equal(parsePlannerCalendar('BEGIN:VCALENDAR\nMETHOD:CANCEL\nEND:VCALENDAR'), null);
});

test('calendar preview resolves elapsed durations across clock changes and rejects conflicting ends', () => {
  const timed = (uid, duration, explicitEnd = []) => [
    'BEGIN:VEVENT', 'UID:' + uid, 'SUMMARY:Elapsed time',
    'DTSTART;TZID=America/New_York:20261101T003000',
    'DURATION:' + duration, ...explicitEnd, 'END:VEVENT',
  ];
  const result = parsePlannerCalendar(calendar(
    timed('accepted', 'PT2H15M30S'),
    timed('zero', 'PT0S'),
    timed('overflow', 'PT99999999999999999H'),
    timed('nominal-day', 'P1D'),
    timed('conflict', 'PT1H', ['DTEND:20261101T060000Z']),
  ));
  assert.equal(result.skipped, 4);
  assert.deepEqual(result.events.map(({ startsAt, endsAt }) => [startsAt, endsAt]), [
    ['2026-11-01T04:30:00.000Z', '2026-11-01T06:45:30.000Z'],
  ]);
});
