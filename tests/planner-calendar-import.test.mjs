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

test('explicit recurring dates exclude, deduplicate, and identify occurrences independently', async () => {
  const start = ':20261101T063000Z';
  const end = ':20261101T073000Z';
  const dates = ['RDATE:20261103T063000Z,20261102T063000Z,20261102T063000Z', 'RDATE:20261104T063000Z',
    'EXDATE:20261101T063000Z,20261103T063000Z'];
  const source = calendar(event('series', start, end, dates));
  const result = parsePlannerCalendar(source);
  assert.deepEqual(result.events.map(row => [row.startsAt, row.endsAt]), [
    ['2026-11-02T06:30:00.000Z', '2026-11-02T07:30:00.000Z'],
    ['2026-11-04T06:30:00.000Z', '2026-11-04T07:30:00.000Z'],
  ]);
  const operationIds = rows => Promise.all(rows.map(calendarImportOperationId));
  assert.equal(new Set(await operationIds(result.events)).size, 2);
  assert.deepEqual(await operationIds(result.events), await operationIds(parsePlannerCalendar(source).events));
  assert.equal(parsePlannerCalendar(calendar(event('series', start, end, ['RDATE:' + Array(101).fill('20261102T063000Z').join(',')]))), null);
});

test('period-valued repeat dates preserve their durations and occurrence identities', () => {
  const period = event('period', ':20261101T090000Z', ':20261101T093000Z', [
    'RRULE:FREQ=DAILY;COUNT=2',
    'RDATE;VALUE=PERIOD:20261101T090000Z/PT45M,20261102T090000Z/20261102T103000Z,20261103T090000Z/PT2H',
    'RDATE;VALUE=PERIOD:20261102T090000Z/PT90M',
    'EXDATE:20261103T090000Z',
  ]);
  const invalid = event('invalid-period', ':20261101T090000Z', ':20261101T093000Z',
    ['RDATE;VALUE=PERIOD:20261102T090000Z/20261102T080000Z']);
  const conflicting = event('conflicting-period', ':20261101T090000Z', ':20261101T093000Z',
    ['RDATE;VALUE=PERIOD:20261102T090000Z/PT1H,20261102T090000Z/PT2H']);
  const zone = ';TZID=America/New_York:';
  const shifted = event('calendar-day', zone + '20261030T090000', zone + '20261030T093000',
    ['RDATE;TZID=America/New_York;VALUE=PERIOD:20261031T090000/P1D']);
  const result = parsePlannerCalendar(calendar(period, invalid, conflicting, shifted));
  assert.equal(result.skipped, 2);
  const dates = uid => result.events.filter(row => row.uid === uid).map(({ startsAt, endsAt, occurrence }) => [startsAt, endsAt, occurrence]);
  assert.deepEqual(dates('period'), [
    ['2026-11-01T09:00:00.000Z', '2026-11-01T09:45:00.000Z', undefined],
    ['2026-11-02T09:00:00.000Z', '2026-11-02T10:30:00.000Z', '2026-11-02T09:00:00.000Z'],
  ]);
  assert.deepEqual(dates('calendar-day').at(-1),
    ['2026-10-31T13:00:00.000Z', '2026-11-01T14:00:00.000Z', '2026-10-31T13:00:00.000Z']);
});

test('individual recurring moves and cancellations preserve the original import identity', async () => {
  const base = event('series', ':20261101T063000Z', ':20261101T073000Z', ['RRULE:FREQ=DAILY;COUNT=3']);
  const moved = event('series', ':20261102T090000Z', ':20261102T100000Z', ['RECURRENCE-ID:20261102T063000Z']);
  const cancelled = ['BEGIN:VEVENT', 'UID:series', 'RECURRENCE-ID:20261103T063000Z', 'STATUS:CANCELLED', 'END:VEVENT'];
  const original = parsePlannerCalendar(calendar(base)).events;
  const result = parsePlannerCalendar(calendar(moved, cancelled, base));
  assert.equal(result.skipped, 0);
  assert.deepEqual(result.events.map(row => row.startsAt), ['2026-11-01T06:30:00.000Z', '2026-11-02T09:00:00.000Z']);
  assert.equal(await calendarImportOperationId(result.events[1]), await calendarImportOperationId(original[1]));
  const movedBase = event('series', ':20261101T090000Z', ':20261101T100000Z', ['RECURRENCE-ID:20261101T063000Z']);
  const first = parsePlannerCalendar(calendar(base, movedBase)).events[0];
  assert.equal(await calendarImportOperationId(first), await calendarImportOperationId(original[0]));

  const range = moved.map(line => line.replace('RECURRENCE-ID:', 'RECURRENCE-ID;RANGE=THISANDPRIOR:'));
  assert.deepEqual(parsePlannerCalendar(calendar(base, range)).events, []);
  assert.deepEqual(parsePlannerCalendar(calendar(base, moved, moved)).events, []);
  assert.deepEqual(parsePlannerCalendar(calendar(moved)).events, []);
});

test('range overrides propagate timing by original identity and preserve explicit exceptions', async () => {
  const base = event('range', ':20261101T063000Z', ':20261101T073000Z', [
    'RRULE:FREQ=DAILY;COUNT=5', 'EXDATE:20261102T063000Z',
  ]);
  const range = event('range', ':20261102T083000Z', ':20261102T101500Z',
    ['RECURRENCE-ID;RANGE=THISANDFUTURE:20261102T063000Z']);
  const single = event('range', ':20261031T200000Z', ':20261031T210000Z', ['RECURRENCE-ID:20261104T063000Z']);
  const original = parsePlannerCalendar(calendar(base)).events;
  const { events, skipped } = parsePlannerCalendar(calendar(single, range, base));
  assert.equal(skipped, 0);
  assert.deepEqual(events.map(row => [row.startsAt, row.endsAt]), [
    ['2026-11-01T06:30:00.000Z', '2026-11-01T07:30:00.000Z'],
    ['2026-11-03T08:30:00.000Z', '2026-11-03T10:15:00.000Z'],
    ['2026-10-31T20:00:00.000Z', '2026-10-31T21:00:00.000Z'],
    ['2026-11-05T08:30:00.000Z', '2026-11-05T10:15:00.000Z'],
  ]);
  assert.deepEqual(await Promise.all(events.map(calendarImportOperationId)),
    await Promise.all(original.map(calendarImportOperationId)));
});

test('all-day range overrides preserve calendar days across a clock change and support cancellation', () => {
  const base = event('day-range', ';VALUE=DATE:20261030', ';VALUE=DATE:20261031', ['RRULE:FREQ=DAILY;COUNT=5']);
  const range = event('day-range', ';VALUE=DATE:20261101', ';VALUE=DATE:20261103',
    ['RECURRENCE-ID;VALUE=DATE;RANGE=THISANDFUTURE:20261031']);
  const stop = ['BEGIN:VEVENT', 'UID:day-range', 'RECURRENCE-ID;RANGE=THISANDFUTURE;VALUE=DATE:20261102',
    'STATUS:CANCELLED', 'END:VEVENT'];
  const { events } = parsePlannerCalendar(calendar(stop, range, base), 'America/New_York');
  assert.deepEqual(events.map(row => [row.startsAt, row.endsAt]), [
    ['2026-10-30T04:00:00.000Z', '2026-10-31T04:00:00.000Z'],
    ['2026-11-01T04:00:00.000Z', '2026-11-03T05:00:00.000Z'],
    ['2026-11-02T05:00:00.000Z', '2026-11-04T05:00:00.000Z'],
  ]);
});

test('zoned overrides retain occurrence identities across a clock change and respect explicit exclusions', async () => {
  const zone = ';TZID=America/New_York:';
  const base = event('zoned', zone + '20261031T090000', zone + '20261031T100000', ['RRULE:FREQ=DAILY;COUNT=3']);
  const moved = event('zoned', zone + '20261101T110000', zone + '20261101T120000',
    ['RECURRENCE-ID' + zone + '20261101T090000']);
  const original = parsePlannerCalendar(calendar(base)).events;
  const changed = parsePlannerCalendar(calendar(base, moved)).events;
  assert.deepEqual(changed.map(row => row.startsAt), [
    '2026-10-31T13:00:00.000Z', '2026-11-01T16:00:00.000Z', '2026-11-02T14:00:00.000Z',
  ]);
  assert.equal(await calendarImportOperationId(changed[1]), await calendarImportOperationId(original[1]));

  const excluded = base.toSpliced(-1, 0, 'EXDATE' + zone + '20261101T090000');
  const invalidMove = moved.map(line => line.startsWith('DTEND') ? 'DTEND:invalid' : line);
  assert.deepEqual(parsePlannerCalendar(calendar(excluded, invalidMove)).events, [original[0], original[2]]);
});

test('calendar import bounds combined recurrence expansion even when exclusions keep the preview small', () => {
  const excluded = Array.from({ length: 100 }, (_, index) => {
    const date = new Date(Date.UTC(2026, 10, 1 + index));
    return date.toISOString().replace(/[-:]/g, '').replace('.000', '');
  });
  const series = index => event('series-' + index, ':20261101T000000Z', ':20261101T010000Z',
    ['RRULE:FREQ=DAILY;COUNT=100', 'EXDATE:' + excluded.join(',')]);
  assert.deepEqual(parsePlannerCalendar(calendar(series(0))), { events: [], skipped: 1 });
  assert.equal(parsePlannerCalendar(calendar(...Array.from({ length: 8 }, (_, index) => series(index)))), null);
});

test('explicit all-day dates preserve the number of local days over a clock change', () => {
  const file = calendar(event('all-day-repeat', ';VALUE=DATE:20261030', ';VALUE=DATE:20261101',
    ['RDATE;VALUE=DATE:20261101']));
  const result = parsePlannerCalendar(file, 'America/New_York');
  assert.equal(result.events[1].startsAt, '2026-11-01T04:00:00.000Z');
  assert.equal(result.events[1].endsAt, '2026-11-03T05:00:00.000Z');
});

test('bounded daily and weekly rules preserve wall time and apply exclusions after counting dates', () => {
  const zoned = ';TZID=America/New_York:';
  const daily = event('daily', zoned + '20261031T090000', zoned + '20261031T093000', [
    'RRULE:FREQ=DAILY;COUNT=3', 'EXDATE;TZID=America/New_York:20261101T090000',
  ]);
  const weekly = event('weekly', ';VALUE=DATE:20261101', ';VALUE=DATE:20261102',
    ['RRULE:FREQ=WEEKLY;INTERVAL=2;UNTIL=20261129']);
  const tooLarge = event('too-large', ':20261101T090000Z', ':20261101T093000Z', ['RRULE:FREQ=DAILY;COUNT=101']);
  const unsupported = event('unsupported', ':20261101T090000Z', ':20261101T093000Z',
    ['RRULE:FREQ=WEEKLY;BYDAY=1MO;COUNT=3']);
  const inclusive = event('inclusive', zoned + '20261031T090000', zoned + '20261031T093000',
    ['RRULE:FREQ=DAILY;UNTIL=20261101T140000Z']);
  const result = parsePlannerCalendar(calendar(daily, weekly, tooLarge, unsupported, inclusive), 'America/New_York');
  assert.equal(result.skipped, 2);
  assert.deepEqual(result.events.filter(row => row.uid === 'daily').map(row => row.startsAt),
    ['2026-10-31T13:00:00.000Z', '2026-11-02T14:00:00.000Z']);
  assert.deepEqual(result.events.filter(row => row.uid === 'weekly').map(row => row.startsAt),
    ['2026-11-01T04:00:00.000Z', '2026-11-15T05:00:00.000Z', '2026-11-29T05:00:00.000Z']);
  assert.deepEqual(result.events.filter(row => row.uid === 'inclusive').map(row => row.startsAt),
    ['2026-10-31T13:00:00.000Z', '2026-11-01T14:00:00.000Z']);
});

test('daily weekday filters apply after the interval and before counting occurrences', () => {
  const zoned = ';TZID=America/New_York:';
  const filtered = event('filtered', zoned + '20261030T090000', zoned + '20261030T093000', [
    'RRULE:FREQ=DAILY;INTERVAL=2;COUNT=4;BYDAY=MO,TU,WE,TH,FR',
    'EXDATE;TZID=America/New_York:20261103T090000',
  ]);
  const inclusive = event('cutoff', ':20261030T090000Z', ':20261030T093000Z',
    ['RRULE:FREQ=DAILY;BYDAY=FR,MO;UNTIL=20261102T090000Z']);
  const weekend = event('weekend', ':20261030T090000Z', ':20261030T093000Z',
    ['RRULE:FREQ=DAILY;BYDAY=FR,MO;UNTIL=20261101T090000Z']);
  const invalid = event('ordinal', ':20261030T090000Z', ':20261030T093000Z',
    ['RRULE:FREQ=DAILY;COUNT=2;BYDAY=1FR']);
  const mismatch = event('mismatch', ':20261030T090000Z', ':20261030T093000Z',
    ['RRULE:FREQ=DAILY;COUNT=2;BYDAY=MO']);
  const result = parsePlannerCalendar(calendar(filtered, inclusive, weekend, invalid, mismatch));
  assert.equal(result.skipped, 2);
  const starts = uid => result.events.filter(row => row.uid === uid).map(row => row.startsAt);
  assert.deepEqual(starts('filtered'), ['2026-10-30T13:00:00.000Z', '2026-11-05T14:00:00.000Z', '2026-11-09T14:00:00.000Z']);
  assert.deepEqual(starts('cutoff'), ['2026-10-30T09:00:00.000Z', '2026-11-02T09:00:00.000Z']);
  assert.deepEqual(starts('weekend'), ['2026-10-30T09:00:00.000Z']);
});

test('month filters preserve daily, weekly, and monthly interval steps', () => {
  const make = (uid, start, rule) => event(uid, ':' + start + 'T090000Z', ':' + start + 'T093000Z', ['RRULE:' + rule]);
  const result = parsePlannerCalendar(calendar(
    make('daily', '20261030', 'FREQ=DAILY;INTERVAL=2;BYMONTH=10,12;BYDAY=MO,TU,WE,TH,FR;COUNT=3'),
    make('weekly', '20261127', 'FREQ=WEEKLY;INTERVAL=2;BYMONTH=11,1;BYDAY=FR;COUNT=3'),
    make('month-day', '20260131', 'FREQ=MONTHLY;BYMONTH=1,3,5;BYMONTHDAY=-1;UNTIL=20260531T090000Z'),
    make('cutoff', '20261127', 'FREQ=WEEKLY;BYMONTH=11,1;UNTIL=20261231T090000Z'),
    make('invalid', '20261127', 'FREQ=DAILY;BYMONTH=11,13;COUNT=2'),
    make('mismatch', '20261127', 'FREQ=MONTHLY;BYMONTH=12;COUNT=2'),
  ));
  assert.equal(result.skipped, 2);
  const dates = uid => result.events.filter(row => row.uid === uid).map(row => row.startsAt.slice(0, 10));
  assert.deepEqual(dates('daily'), ['2026-10-30', '2026-12-01', '2026-12-03']);
  assert.deepEqual(dates('weekly'), ['2026-11-27', '2027-01-08', '2027-01-22']);
  assert.deepEqual(dates('month-day'), ['2026-01-31', '2026-03-31', '2026-05-31']);
  assert.deepEqual(dates('cutoff'), ['2026-11-27']);
});

test('weekly weekday rules use the configured week start for interval and count', () => {
  const weekly = (uid, weekStart = '') => event(uid, ':20261104T090000Z', ':20261104T093000Z',
    ['RRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=3;BYDAY=WE,SU' + weekStart]);
  const result = parsePlannerCalendar(calendar(weekly('monday'), weekly('sunday', ';WKST=SU')));
  const days = uid => result.events.filter(row => row.uid === uid).map(row => row.startsAt.slice(0, 10));
  assert.deepEqual(days('monday'), ['2026-11-04', '2026-11-08', '2026-11-18']);
  assert.deepEqual(days('sunday'), ['2026-11-04', '2026-11-15', '2026-11-18']);
});

test('weekly positions honor week start, month filters, and invalid local times', () => {
  const make = (uid, start, rule) => event(uid, ':' + start + 'T090000Z', ':' + start + 'T093000Z', ['RRULE:' + rule]);
  const zone = ';TZID=America/New_York:';
  const result = parsePlannerCalendar(calendar(
    make('sunday-start', '20261030', 'FREQ=WEEKLY;INTERVAL=2;COUNT=3;BYDAY=FR,SU;WKST=SU;BYSETPOS=-1'),
    make('monday-start', '20261030', 'FREQ=WEEKLY;COUNT=3;BYDAY=FR,SU;BYSETPOS=-1'),
    make('month-filter', '20261130', 'FREQ=WEEKLY;BYDAY=MO,FR;BYMONTH=11,1;BYSETPOS=-1;UNTIL=20261231T090000Z'),
    event('spring-gap', zone + '20260301T023000', zone + '20260301T030000',
      ['RRULE:FREQ=WEEKLY;BYDAY=SA,SU;BYSETPOS=-1;COUNT=3']),
  ));
  assert.equal(result.skipped, 1);
  const starts = uid => result.events.filter(row => row.uid === uid).map(row => row.startsAt);
  assert.deepEqual(starts('sunday-start'), ['2026-10-30T09:00:00.000Z', '2026-11-13T09:00:00.000Z', '2026-11-27T09:00:00.000Z']);
  assert.deepEqual(starts('month-filter'), ['2026-11-30T09:00:00.000Z']);
  assert.deepEqual(starts('spring-gap'), ['2026-03-01T07:30:00.000Z', '2026-03-07T07:30:00.000Z', '2026-03-15T06:30:00.000Z']);
});

test('daily rules skip unavailable local starts without losing later occurrences', () => {
  const zoned = ';TZID=America/New_York:';
  const spring = event('spring', zoned + '20260307T023000', zoned + '20260307T030000', ['RRULE:FREQ=DAILY;COUNT=3']);
  const fall = event('fall', zoned + '20261031T013000', zoned + '20261031T020000',
    ['RRULE:FREQ=DAILY;UNTIL=20261102T063000Z']);
  const result = parsePlannerCalendar(calendar(spring, fall));
  const starts = uid => result.events.filter(row => row.uid === uid).map(row => row.startsAt);
  assert.deepEqual(starts('spring'), ['2026-03-07T07:30:00.000Z', '2026-03-09T06:30:00.000Z', '2026-03-10T06:30:00.000Z']);
  assert.deepEqual(starts('fall'), ['2026-10-31T05:30:00.000Z', '2026-11-02T06:30:00.000Z']);
});

test('monthly rules skip missing dates without consuming the occurrence count', () => {
  const monthly = (uid, rule) => event(uid, ':20260131T090000Z', ':20260131T093000Z',
    ['RRULE:FREQ=MONTHLY;' + rule]);
  const result = parsePlannerCalendar(calendar(monthly('count', 'COUNT=4'), monthly('until', 'INTERVAL=2;UNTIL=20260731T090000Z')));
  const days = uid => result.events.filter(row => row.uid === uid).map(row => row.startsAt.slice(0, 10));
  assert.deepEqual(days('count'), ['2026-01-31', '2026-03-31', '2026-05-31', '2026-07-31']);
  assert.deepEqual(days('until'), ['2026-01-31', '2026-03-31', '2026-05-31', '2026-07-31']);
});

test('monthly rules support several month days including dates counted from month end', () => {
  const monthly = (uid, dayRule) => event(uid, ';VALUE=DATE:20260115', ';VALUE=DATE:20260116',
    ['RRULE:FREQ=MONTHLY;COUNT=5;BYMONTHDAY=' + dayRule]);
  const result = parsePlannerCalendar(calendar(monthly('valid', '-1,15,31'), monthly('invalid', '0,15'),
    monthly('mismatched', '-1')), 'UTC');
  assert.equal(result.skipped, 2);
  assert.deepEqual(result.events.map(row => row.startsAt.slice(0, 10)),
    ['2026-01-15', '2026-01-31', '2026-02-15', '2026-02-28', '2026-03-15']);
});

test('monthly weekday rules support ordinals from either end and intersect selected month dates', () => {
  const monthly = (uid, start, rule) => event(uid, ':' + start + 'T090000Z', ':' + start + 'T093000Z',
    ['RRULE:FREQ=MONTHLY;COUNT=3;' + rule]);
  const result = parsePlannerCalendar(calendar(
    monthly('second', '20260113', 'BYDAY=2TU'),
    monthly('last', '20260130', 'BYDAY=-1FR'),
    monthly('intersection', '20260102', 'BYDAY=FR;BYMONTHDAY=1,2,3,4,5,6,7'),
  ));
  const starts = uid => result.events.filter(row => row.uid === uid).map(row => row.startsAt.slice(0, 10));
  assert.deepEqual(starts('second'), ['2026-01-13', '2026-02-10', '2026-03-10']);
  assert.deepEqual(starts('last'), ['2026-01-30', '2026-02-27', '2026-03-27']);
  assert.deepEqual(starts('intersection'), ['2026-01-02', '2026-02-06', '2026-03-06']);
});

test('monthly set positions select first and last matching weekdays in chronological order', () => {
  const dates = ['RRULE:FREQ=MONTHLY;COUNT=4;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1,1'];
  const valid = event('business-days', ':20260101T090000Z', ':20260101T093000Z', dates);
  const invalid = event('missing-filter', ':20260101T090000Z', ':20260101T093000Z',
    ['RRULE:FREQ=MONTHLY;COUNT=4;BYSETPOS=-1']);
  const result = parsePlannerCalendar(calendar(valid, invalid));
  assert.equal(result.skipped, 1);
  assert.deepEqual(result.events.map(row => row.startsAt.slice(0, 10)),
    ['2026-01-01', '2026-01-30', '2026-02-02', '2026-02-27']);
});

test('yearly rules preserve the month and day through non-leap years and century boundaries', () => {
  const yearly = (uid, rule) => event(uid, ';VALUE=DATE:20960229', ';VALUE=DATE:20960301',
    ['RRULE:FREQ=YEARLY;' + rule]);
  const source = calendar(yearly('count', 'COUNT=3'), yearly('until', 'INTERVAL=2;UNTIL=21040229'));
  const rows = parsePlannerCalendar(source, 'UTC').events;
  const starts = uid => rows.filter(row => row.uid === uid).map(row => row.startsAt.slice(0, 10));
  assert.deepEqual(starts('count'), ['2096-02-29', '2104-02-29', '2108-02-29']);
  assert.deepEqual(starts('until'), ['2096-02-29', '2104-02-29']);
  assert.deepEqual(rows.filter(row => row.uid === 'until').map(row => row.endsAt.slice(0, 10)),
    ['2096-03-01', '2104-03-01']);
});

test('short sparse series do not spend recurrence work past their cutoff', () => {
  const series = Array.from({ length: 30 }, (_, index) => event(
    'sparse-' + index, ';VALUE=DATE:20240731', ';VALUE=DATE:20240801',
    ['RRULE:FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=23;UNTIL=20240731'],
  ));
  const result = parsePlannerCalendar(calendar(...series), 'UTC');
  assert.equal(result.skipped, 0);
  assert.equal(result.events.length, 30);
  assert.ok(result.events.every(row => row.startsAt === '2024-07-31T00:00:00.000Z'));

  const zoned = ';TZID=Pacific/Auckland:';
  const rollover = event('utc-cutoff', zoned + '20260101T003000', zoned + '20260101T010000',
    ['RRULE:FREQ=MONTHLY;UNTIL=20260131T113000Z']);
  const starts = parsePlannerCalendar(calendar(rollover)).events.map(row => row.startsAt);
  assert.deepEqual(starts, ['2025-12-31T11:30:00.000Z', '2026-01-31T11:30:00.000Z']);
});

test('times without a zone use the supplied browser zone and skip ambiguous or nonexistent times', () => {
  const floating = event('floating', ':20261101T030015', ':20261101T040000');
  const ambiguous = event('ambiguous', ':20261101T013000', ':20261101T030000');
  const skippedHour = event('nonexistent', ':20260308T023000', ':20260308T040000');
  const unknownZone = event('unknown', ';TZID=Unknown/City:20261101T030000', ':20261101T040000');
  const source = calendar(floating, ambiguous, skippedHour, unknownZone);
  assert.equal(parsePlannerCalendar(source).events.length, 0);
  const result = parsePlannerCalendar(source, 'America/New_York');
  assert.equal(result.skipped, 3);
  assert.deepEqual(result.events.map(({ startsAt, endsAt, floatingTimeZone }) => [startsAt, endsAt, floatingTimeZone]), [
    ['2026-11-01T08:00:15.000Z', '2026-11-01T09:00:00.000Z', 'America/New_York'],
  ]);
});

test('all-day dates use exclusive local midnight boundaries across daylight saving', () => {
  const oneDay = ['BEGIN:VEVENT', 'UID:all-day', 'SUMMARY:All day', 'DTSTART;VALUE=DATE:20261101', 'END:VEVENT'];
  const twoDays = event('two-days', ';VALUE=DATE:20261101', ';VALUE=DATE:20261103');
  const mixed = event('mixed', ';VALUE=DATE:20261101', ':20261102T050000Z');
  const invalid = event('invalid', ';VALUE=DATE:20260230', ';VALUE=DATE:20260302');
  assert.equal(parsePlannerCalendar(calendar(oneDay)).skipped, 1);
  const result = parsePlannerCalendar(calendar(oneDay, twoDays, mixed, invalid), 'America/New_York');
  assert.equal(result.skipped, 2);
  assert.deepEqual(result.events.map(({ allDay, startsAt, endsAt }) => [allDay, startsAt, endsAt]), [
    [true, '2026-11-01T04:00:00.000Z', '2026-11-02T05:00:00.000Z'],
    [true, '2026-11-01T04:00:00.000Z', '2026-11-03T05:00:00.000Z'],
  ]);
});

test('calendar preview applies nominal days before elapsed time across clock changes', () => {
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
    timed('mixed-duration', 'P1DT1H15M'),
    timed('conflict', 'PT1H', ['DTEND:20261101T060000Z']),
  ));
  assert.equal(result.skipped, 3);
  assert.deepEqual(result.events.map(({ startsAt, endsAt }) => [startsAt, endsAt]), [
    ['2026-11-01T04:30:00.000Z', '2026-11-01T06:45:30.000Z'],
    ['2026-11-01T04:30:00.000Z', '2026-11-02T05:30:00.000Z'],
    ['2026-11-01T04:30:00.000Z', '2026-11-02T06:45:00.000Z'],
  ]);
});

test('all-day duration accepts whole days and weeks and refuses timed or overflowing values', () => {
  const allDay = (uid, duration, extra = []) => ['BEGIN:VEVENT', 'UID:' + uid, 'SUMMARY:All day',
    'DTSTART;VALUE=DATE:20261101', 'DURATION:' + duration, ...extra, 'END:VEVENT'];
  const result = parsePlannerCalendar(calendar(
    allDay('days', 'P2D'), allDay('weeks', 'P1W'), allDay('elapsed', 'PT24H'),
    allDay('mixed', 'P1WT1H'), allDay('too-large', 'P9007199254740991D'), allDay('negative', '-P1D'),
    allDay('both-end-and-duration', 'P1D', ['DTEND;VALUE=DATE:20261102']),
  ), 'America/New_York');
  assert.equal(result.skipped, 5);
  assert.deepEqual(result.events.map(row => row.endsAt), ['2026-11-03T05:00:00.000Z', '2026-11-08T05:00:00.000Z']);
});

test('yearly month selection expands in order and preserves the starting day', () => {
  const series = rule => event('selected-months', ';VALUE=DATE:20261031', ';VALUE=DATE:20261101',
    ['RRULE:FREQ=YEARLY;INTERVAL=2;' + rule]);
  const dates = rule => parsePlannerCalendar(calendar(series(rule)), 'UTC').events.map(row => row.startsAt.slice(0, 10));
  assert.deepEqual(dates('COUNT=4;BYMONTH=12,9,10,10,1'), ['2026-10-31', '2026-12-31', '2028-01-31', '2028-10-31']);
  assert.deepEqual(dates('UNTIL=20280131;BYMONTH=12,10,1'), ['2026-10-31', '2026-12-31', '2028-01-31']);
  assert.deepEqual(dates('COUNT=2;BYMONTH=10,13'), []);
  assert.deepEqual(dates('COUNT=2;BYMONTH=12'), []);
});

test('yearly rules with selected months can use month-relative weekdays and month days', () => {
  const dates = (start, rule) => {
    const source = calendar(['BEGIN:VEVENT', 'UID:yearly-filtered', 'SUMMARY:Annual event',
      'DTSTART;VALUE=DATE:' + start, 'RRULE:FREQ=YEARLY;' + rule, 'END:VEVENT']);
    return parsePlannerCalendar(source, 'UTC').events.map(row => row.startsAt.slice(0, 10));
  };
  assert.deepEqual(dates('20260907', 'COUNT=3;BYMONTH=9;BYDAY=1MO'), ['2026-09-07', '2027-09-06', '2028-09-04']);
  assert.deepEqual(dates('20260928', 'COUNT=3;BYMONTH=9,10;BYDAY=-1MO;BYMONTHDAY=-7,-6,-5,-4,-3,-2,-1'),
    ['2026-09-28', '2026-10-26', '2027-09-27']);
  assert.deepEqual(dates('20260930', 'COUNT=3;BYMONTH=9,10;BYMONTHDAY=-1'), ['2026-09-30', '2026-10-31', '2027-09-30']);
  assert.deepEqual(dates('20260907', 'COUNT=3;BYDAY=1MO'), []);
});

test('yearly position filtering applies to all selected months together', () => {
  const dates = (start, position) => {
    const source = calendar(['BEGIN:VEVENT', 'UID:yearly-position', 'SUMMARY:Annual event',
      'DTSTART;VALUE=DATE:' + start, 'RRULE:FREQ=YEARLY;COUNT=3;BYMONTH=9,10;BYDAY=MO;BYSETPOS=' + position, 'END:VEVENT']);
    return parsePlannerCalendar(source, 'UTC').events.map(row => row.startsAt.slice(0, 10));
  };
  assert.deepEqual(dates('20261026', '-1'), ['2026-10-26', '2027-10-25', '2028-10-30']);
  assert.deepEqual(dates('20260907', '1,-1'), ['2026-09-07', '2026-10-26', '2027-09-06']);
  assert.deepEqual(dates('20260928', '-1'), []);
});

test('recurrence positions skip unresolved wall times before selecting a date', () => {
  const zoned = ';TZID=America/New_York:';
  const series = event('clock-gap', zoned + '20260208T023000', zoned + '20260208T033000',
    ['RRULE:FREQ=MONTHLY;COUNT=3;BYDAY=SU;BYSETPOS=2']);
  assert.deepEqual(parsePlannerCalendar(calendar(series)).events.map(row => row.startsAt),
    ['2026-02-08T07:30:00.000Z', '2026-03-15T06:30:00.000Z', '2026-04-12T06:30:00.000Z']);
});
