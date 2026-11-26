import assert from 'node:assert/strict';
import test from 'node:test';
import { localSlotInstants } from '../src/lib/planner-timezone.ts';

test('DST gaps produce no instant and folds expose both possible instants', () => {
  assert.deepEqual(localSlotInstants('2026-03-08', '02:30', 'America/New_York'), []);
  assert.deepEqual(localSlotInstants('2026-11-01', '01:30', 'America/New_York'), [
    '2026-11-01T05:30:00.000Z', '2026-11-01T06:30:00.000Z',
  ]);
  assert.deepEqual(localSlotInstants('2026-04-05', '01:45', 'Australia/Lord_Howe'), [
    '2026-04-04T14:45:00.000Z', '2026-04-04T15:15:00.000Z',
  ]);
});

test('local slots preserve non-whole-hour offsets and reject invalid dates and timezone names', () => {
  assert.deepEqual(localSlotInstants('2026-12-01', '09:00', 'Asia/Kathmandu'), ['2026-12-01T03:15:00.000Z']);
  assert.deepEqual(localSlotInstants('2026-02-29', '09:00', 'UTC'), []);
  assert.throws(() => localSlotInstants('2026-12-01', '09:00', 'Invalid/Zone'), RangeError);
});
