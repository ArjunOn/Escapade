import assert from 'node:assert/strict';
import test from 'node:test';
import { fitsOwnedAvailability, parseAvailability } from '../src/lib/owned-availability.ts';

test('availability validates timezone and rejects overlapping weekday windows', () => {
  const windows = [{ dayOfWeek: 6, startHour: 10, endHour: 12 }];
  assert.ok(parseAvailability({ timeZone: 'UTC', windows }));
  assert.equal(parseAvailability({ timeZone: 'UTC', windows: [...windows, { ...windows[0], startHour: 11 }] }), null);
  assert.equal(parseAvailability({ timeZone: 'Invalid/Zone', windows }), null);
});

test('events fit contiguous local windows including a midnight closing boundary', () => {
  const availability = parseAvailability({ timeZone: 'America/New_York', windows: [
    { dayOfWeek: 6, startHour: 22, endHour: 23 }, { dayOfWeek: 6, startHour: 23, endHour: 24 },
  ] });
  assert.equal(fitsOwnedAvailability('2026-12-06T03:30:00Z', '2026-12-06T05:00:00Z', availability), true);
  assert.equal(fitsOwnedAvailability('2026-12-06T03:30:00Z', '2026-12-06T05:01:00Z', availability), false);
});
