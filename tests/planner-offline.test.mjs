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

test('planner replay aborts on a request deadline or when the owning view closes', async (t) => {
  const entry = { subject: 'subject-a', operationId: 'same-operation', title: 'Walk',
    startsAt: '2026-12-01T09:00:00.000Z', endsAt: '2026-12-01T10:00:00.000Z', timeZone: 'UTC' };
  const deadline = new AbortController();
  const timeout = t.mock.method(AbortSignal, 'timeout', () => deadline.signal);
  t.mock.method(globalThis, 'fetch', (_url, { signal }) => new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  }));
  const view = new AbortController();
  const firstAttempt = submitQueuedPlannerSlot(entry, view.signal);
  deadline.abort(new DOMException('Deadline elapsed', 'TimeoutError'));
  await assert.rejects(firstAttempt, { name: 'TimeoutError' });
  assert.equal(view.signal.aborted, false);
  assert.deepEqual(timeout.mock.calls[0].arguments, [15_000]);

  const secondDeadline = new AbortController();
  timeout.mock.mockImplementation(() => secondDeadline.signal);
  const secondAttempt = submitQueuedPlannerSlot(entry, view.signal);
  view.abort();
  await assert.rejects(secondAttempt, { name: 'AbortError' });
  assert.equal(secondDeadline.signal.aborted, false);
});

test('a rejected slot reopens in its original timezone and elapsed duration', () => {
  assert.deepEqual(plannerConflictFields({ startsAt: '2026-11-01T06:30:00.000Z',
    endsAt: '2026-11-01T07:15:00.000Z', timeZone: 'America/New_York' }),
  { date: '2026-11-01', time: '01:30', duration: '45' });
});

test('queued catalog conflicts retain the venue reference and cannot become manual edits', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ code: 'catalog_event_changed' }, { status: 409 }));
  const entry = { subject: 'subject-a', operationId: 'catalog-operation', title: 'Listed event',
    startsAt: '2026-12-01T09:00:00.000Z', endsAt: '2026-12-01T10:00:00.000Z', timeZone: 'UTC', catalogEventId: 'listing-id' };
  assert.deepEqual(await submitQueuedPlannerSlot(entry), {
    conflict: 'This listing changed. Review it before trying again.', canRevise: false,
  });
  const request = fetch.mock.calls[0].arguments[1];
  assert.equal(JSON.parse(request.body).catalogEventId, entry.catalogEventId);
  assert.equal(JSON.parse(request.body).expectedSubject, entry.subject);
  assert.equal(request.headers['X-Escapade-Planner-Replay'], '1');
});

test('queued cancellation preserves account binding and handles an incompatible version', async (t) => {
  let status = 403;
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status }));
  const operation = { kind: 'cancel', version: 1, subject: 'subject-a', slotId: 'slot-a', operationId: 'cancel:slot-a',
    expectedRevision: 3 };
  assert.equal(await submitQueuedPlannerSlot({ ...operation, version: 2 }), 'pending');
  assert.deepEqual(await submitQueuedPlannerSlot({ ...operation, expectedRevision: undefined }), {
    conflict: 'This cancellation has no saved revision. Review the schedule and confirm it again.', canRevise: false,
  });
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(await submitQueuedPlannerSlot(operation), 'pending');
  status = 409;
  assert.deepEqual(await submitQueuedPlannerSlot(operation), {
    conflict: 'Cancellation was rejected. Check the synced schedule.', canRevise: false,
  });
  status = 204;
  assert.equal(await submitQueuedPlannerSlot(operation), 'saved');
  for (const call of fetch.mock.calls) {
    assert.equal(call.arguments[0], '/api/v1/planner/slots/slot-a');
    assert.equal(call.arguments[1].method, 'DELETE');
    assert.equal(call.arguments[1].headers['X-Escapade-Subject'], operation.subject);
    assert.equal(call.arguments[1].headers['X-Escapade-Slot-Revision'], '3');
  }
});

test('completion replay sends status, account binding, and observed revision', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ completion: {} }));
  const entry = {
    kind: 'complete', version: 1, operationId: 'complete:slot-a', slotId: 'slot-a', subject: 'subject-a',
  };
  assert.deepEqual(await submitQueuedPlannerSlot(entry), {
    conflict: 'This completion has no saved revision. Review the schedule and confirm it again.', canRevise: false,
  });
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(await submitQueuedPlannerSlot({ ...entry, expectedRevision: 2 }), 'saved');
  const [[url, request]] = fetch.mock.calls.map(call => call.arguments);
  assert.equal(url, '/api/v1/planner/slots/slot-a/completion');
  assert.equal(request.method, 'PUT');
  assert.equal(request.headers['X-Escapade-Subject'], 'subject-a');
  assert.equal(request.headers['X-Escapade-Slot-Revision'], '2');
  assert.deepEqual(JSON.parse(request.body), { completeOnly: true });
});
