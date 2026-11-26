import assert from 'node:assert/strict';
import test from 'node:test';
import { plannerConflictFields, submitQueuedPlannerSlot } from '../src/lib/planner-offline.ts';

test('offline retries preserve payload identity, bind the subject, and retain conflicts', async (t) => {
  const calls = [];
  let status = 503;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push([url, JSON.parse(options.body)]);
    return status === 409 ? Response.json({ code: "slot_overlaps" }, { status }) : new Response(null, { status });
  });
  const entry = { subject: 'subject-a', operationId: 'same-operation', title: 'Walk',
    startsAt: '2026-12-01T09:00:00.000Z', endsAt: '2026-12-01T10:00:00.000Z', timeZone: 'UTC' };
  assert.equal(await submitQueuedPlannerSlot(entry), 'pending');
  status = 403;
  assert.equal(await submitQueuedPlannerSlot(entry), 'pending');
  status = 409;
  assert.deepEqual(await submitQueuedPlannerSlot(entry), { conflict: 'This time overlaps a synced activity.', canRevise: true });
  status = 200;
  assert.equal(await submitQueuedPlannerSlot(entry), 'saved');
  assert.ok(calls.every(call => JSON.stringify(call) === JSON.stringify(calls[0])));
  assert.equal(calls[0][1].expectedSubject, entry.subject);
});

test('a rejected slot reopens in its original timezone and elapsed duration', () => {
  assert.deepEqual(plannerConflictFields({ startsAt: '2026-11-01T06:30:00.000Z',
    endsAt: '2026-11-01T07:15:00.000Z', timeZone: 'America/New_York' }),
  { date: '2026-11-01', time: '01:30', duration: '45' });
});
