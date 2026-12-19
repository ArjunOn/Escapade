import assert from 'node:assert/strict';
import test from 'node:test';
import { isValidQueuedAvailability, isValidQueuedGoalProgress, isValidQueuedPlannerOperation, isValidQueuedPreferences, plannerConflictFields, submitQueuedAvailability, submitQueuedGoalProgress, submitQueuedPlannerSlot, submitQueuedPreferences } from '../src/lib/planner-offline.ts';

const queuedAvailability = {
  kind: 'availability', version: 1, subject: 'subject-a', operationId: 'availability-operation', expectedRevision: 4,
  availability: { timeZone: 'Europe/Paris', windows: [{ dayOfWeek: 1, startHour: 9, endHour: 17 }] },
};
const queuedPreferences = {
  kind: 'preferences', version: 1, subject: 'subject-a', operationId: 'preferences-operation', expectedRevision: 2,
  preferences: { interests: [' Jazz ', 'Hiking'], vibes: ['Calm'], travelMode: 'walk' },
};
const queuedGoalProgress = {
  kind: 'goal-progress', version: 1, subject: 'subject-a', operationId: 'goal-progress-operation', goalId: 'goal-a',
  expectedCurrentValue: 1, currentValue: 2, status: 'active',
};

test('goal drafts are rendered only when their version and progress fields are supported', () => {
  assert.equal(isValidQueuedGoalProgress(queuedGoalProgress), true);
  for (const invalid of [
    { ...queuedGoalProgress, version: 2 },
    { ...queuedGoalProgress, currentValue: Number.NaN },
    { ...queuedGoalProgress, expectedCurrentValue: -1 },
    { ...queuedGoalProgress, status: 'abandoned' },
    { ...queuedGoalProgress, goalId: '' },
  ]) assert.equal(isValidQueuedGoalProgress(invalid), false);
});

test('availability drafts are accepted only when their version and windows are supported', () => {
  assert.equal(isValidQueuedAvailability(queuedAvailability), true);
  for (const invalid of [
    { ...queuedAvailability, version: 2 },
    { ...queuedAvailability, expectedRevision: 2_147_483_648 },
    { ...queuedAvailability, availability: null },
    { ...queuedAvailability, availability: { timeZone: 'Not/AZone', windows: [] } },
    { ...queuedAvailability, availability: { timeZone: 'UTC', windows: [{ dayOfWeek: 7, startHour: 9, endHour: 17 }] } },
    { ...queuedAvailability, availability: { timeZone: 'UTC', windows: [{ dayOfWeek: 1, startHour: 17, endHour: 17 }] } },
    { ...queuedAvailability, availability: { timeZone: 'UTC', windows: [
      { dayOfWeek: 1, startHour: 9, endHour: 13 }, { dayOfWeek: 1, startHour: 12, endHour: 17 },
    ] } },
  ]) assert.equal(isValidQueuedAvailability(invalid), false);
});

test('preference drafts are accepted only when their version and labels are supported', () => {
  assert.equal(isValidQueuedPreferences(queuedPreferences), true);
  for (const invalid of [
    { ...queuedPreferences, version: 2 },
    { ...queuedPreferences, expectedRevision: -1 },
    { ...queuedPreferences, preferences: null },
    { ...queuedPreferences, preferences: { ...queuedPreferences.preferences, interests: 'jazz' } },
    { ...queuedPreferences, preferences: { ...queuedPreferences.preferences, vibes: [''] } },
    { ...queuedPreferences, preferences: { ...queuedPreferences.preferences, interests: ['x'.repeat(49)] } },
    { ...queuedPreferences, preferences: { ...queuedPreferences.preferences, travelMode: 'drive' } },
  ]) assert.equal(isValidQueuedPreferences(invalid), false);
});

test('queued goal progress replay binds the account and compares the saved value', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, '/api/goals/goal-a');
    assert.equal(options.method, 'PATCH');
    assert.equal(options.headers['X-Escapade-Subject'], queuedGoalProgress.subject);
    return Response.json({ goal: { id: 'goal-a', currentValue: 2, status: 'active' } });
  });
  assert.deepEqual(await submitQueuedGoalProgress(queuedGoalProgress), {
    status: 'saved', state: { goalId: 'goal-a', currentValue: 2, status: 'active' },
  });
  assert.deepEqual(JSON.parse(fetch.mock.calls[0].arguments[1].body), {
    currentValue: 2, expectedCurrentValue: 1, status: 'active',
  });
});

test('goal replay recognizes an identical lost success and retains competing progress for review', async (t) => {
  let latest = { id: 'goal-a', currentValue: 2, status: 'active' };
  const fetch = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.headers['X-Escapade-Subject'], queuedGoalProgress.subject);
    if (url === '/api/goals/goal-a') return Response.json({ code: 'goal_progress_changed' }, { status: 409 });
    assert.equal(url, '/api/goals');
    return Response.json({ goals: [latest] });
  });
  assert.deepEqual(await submitQueuedGoalProgress(queuedGoalProgress), {
    status: 'saved', state: { goalId: 'goal-a', currentValue: 2, status: 'active' },
  });
  assert.equal(fetch.mock.callCount(), 2);

  fetch.mock.resetCalls();
  latest = { id: 'goal-a', currentValue: 4, status: 'active' };
  assert.deepEqual(await submitQueuedGoalProgress(queuedGoalProgress), {
    status: 'conflict', state: { goalId: 'goal-a', currentValue: 4, status: 'active' },
    message: 'Goal progress changed in another session. Review the saved value before discarding this device draft.',
  });

  fetch.mock.resetCalls();
  latest = { id: 'goal-a', currentValue: 1, status: 'abandoned' };
  const abandoned = await submitQueuedGoalProgress(queuedGoalProgress);
  assert.equal(abandoned.status, 'conflict');
  assert.deepEqual(abandoned.state, { goalId: 'goal-a', currentValue: 1, status: 'abandoned' });
});

test('goal replay retains transient failures and distinguishes session changes, rejection, and unsupported versions', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('offline'); });
  assert.equal(await submitQueuedGoalProgress(queuedGoalProgress), 'pending');
  fetch.mock.mockImplementation(async () => Response.json({ code: 'session_changed' }, { status: 403 }));
  assert.equal(await submitQueuedGoalProgress(queuedGoalProgress), 'session_changed');
  fetch.mock.mockImplementation(async () => Response.json({ error: 'invalid' }, { status: 400 }));
  assert.equal(await submitQueuedGoalProgress(queuedGoalProgress), 'rejected');
  fetch.mock.resetCalls();
  assert.deepEqual(await submitQueuedGoalProgress({ ...queuedGoalProgress, version: 2 }), {
    status: 'conflict', state: null, message: 'This goal update cannot be synced. Review the saved goal.',
  });
  assert.equal(fetch.mock.callCount(), 0);
});

test('queued preferences replay sends the observed revision and active account', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, '/api/v1/planner/preferences');
    assert.equal(options.method, 'PUT');
    assert.equal(options.headers['X-Escapade-Subject'], queuedPreferences.subject);
    return Response.json({ preferences: { ...queuedPreferences.preferences, interests: ['Jazz', 'Hiking'] }, revision: 3 });
  });
  assert.deepEqual(await submitQueuedPreferences(queuedPreferences), {
    status: 'saved', state: { preferences: { ...queuedPreferences.preferences, interests: ['Jazz', 'Hiking'] }, revision: 3 },
  });
  assert.deepEqual(JSON.parse(fetch.mock.calls[0].arguments[1].body), {
    ...queuedPreferences.preferences, expectedRevision: queuedPreferences.expectedRevision,
  });
});

test('stale preferences replay recognizes a lost success only on matching state and otherwise preserves a conflict', async (t) => {
  let latest = { ...queuedPreferences.preferences, interests: ['Jazz', 'Hiking'] };
  const fetch = t.mock.method(globalThis, 'fetch', async (_url, options) => options.method === 'PUT'
    ? Response.json({ code: 'stale_preferences' }, { status: 409 })
    : Response.json({ preferences: latest, revision: 3 }));
  assert.deepEqual(await submitQueuedPreferences(queuedPreferences), {
    status: 'saved', state: { preferences: latest, revision: 3 },
  });
  assert.equal(fetch.mock.callCount(), 2);
  assert.equal(fetch.mock.calls[1].arguments[1].headers['X-Escapade-Subject'], queuedPreferences.subject);

  fetch.mock.resetCalls();
  latest = { interests: ['Cinema'], vibes: ['Quiet'], travelMode: 'standard' };
  assert.deepEqual(await submitQueuedPreferences(queuedPreferences), {
    status: 'conflict', state: { preferences: latest, revision: 3 },
    message: 'Preferences changed in another session. Review your draft before replacing it.',
  });
});

test('preferences replay retains transient failures, session changes and unsupported versions', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('offline'); });
  assert.equal(await submitQueuedPreferences(queuedPreferences), 'pending');
  fetch.mock.mockImplementation(async () => Response.json({ code: 'session_changed' }, { status: 403 }));
  assert.equal(await submitQueuedPreferences(queuedPreferences), 'session_changed');
  fetch.mock.resetCalls();
  assert.deepEqual(await submitQueuedPreferences({ ...queuedPreferences, version: 2 }), {
    status: 'conflict', state: null, message: 'These preferences cannot be synced. Load the latest saved preferences.',
  });
  assert.equal(fetch.mock.callCount(), 0);
});

test('queued availability replay sends the observed revision and active account', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, '/api/v1/planner/availability');
    assert.equal(options.method, 'PUT');
    assert.equal(options.headers['X-Escapade-Subject'], queuedAvailability.subject);
    return Response.json({ availability: queuedAvailability.availability, revision: 5 });
  });
  assert.deepEqual(await submitQueuedAvailability(queuedAvailability), {
    status: 'saved', state: { availability: queuedAvailability.availability, revision: 5 },
  });
  assert.deepEqual(JSON.parse(fetch.mock.calls[0].arguments[1].body), {
    ...queuedAvailability.availability, expectedRevision: queuedAvailability.expectedRevision,
  });
});

test('availability replay treats a lost success response as saved only when the server matches the queued draft', async (t) => {
  const changedByAnotherTab = { timeZone: 'America/New_York', windows: [{ dayOfWeek: 2, startHour: 10, endHour: 16 }] };
  const fetch = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.headers['X-Escapade-Subject'], queuedAvailability.subject);
    if (options.method === 'PUT') return Response.json({ code: 'stale_availability' }, { status: 409 });
    return Response.json({ availability: options.method ? null : queuedAvailability.availability, revision: 5 });
  });
  assert.deepEqual(await submitQueuedAvailability(queuedAvailability), {
    status: 'saved', state: { availability: queuedAvailability.availability, revision: 5 },
  });
  assert.equal(fetch.mock.callCount(), 2);

  fetch.mock.resetCalls();
  fetch.mock.mockImplementation(async (_url, options) => options.method === 'PUT'
    ? Response.json({ code: 'stale_availability' }, { status: 409 })
    : Response.json({ availability: changedByAnotherTab, revision: 5 }));
  assert.deepEqual(await submitQueuedAvailability(queuedAvailability), {
    status: 'conflict', state: { availability: changedByAnotherTab, revision: 5 },
    message: 'Availability changed in another session. Review your draft before replacing it.',
  });
});

test('transient availability replay errors retain the queued operation and unsupported versions never write', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('offline'); });
  assert.equal(await submitQueuedAvailability(queuedAvailability), 'pending');
  assert.equal(fetch.mock.callCount(), 1);

  fetch.mock.resetCalls();
  assert.deepEqual(await submitQueuedAvailability({ ...queuedAvailability, version: 2 }), {
    status: 'conflict', state: null, message: 'This availability update cannot be synced. Load the latest saved hours.',
  });
  assert.equal(fetch.mock.callCount(), 0);
});

test('availability replay keeps session changes, server rejection, and incomplete success responses distinct', async (t) => {
  let response = Response.json({ code: 'session_changed' }, { status: 403 });
  const fetch = t.mock.method(globalThis, 'fetch', async (_url, options) => {
    assert.equal(options.headers['X-Escapade-Subject'], queuedAvailability.subject);
    return response;
  });
  assert.equal(await submitQueuedAvailability(queuedAvailability), 'session_changed');
  response = Response.json({ code: 'invalid_availability' }, { status: 400 });
  assert.equal(await submitQueuedAvailability(queuedAvailability), 'rejected');
  response = Response.json({ availability: queuedAvailability.availability, revision: queuedAvailability.expectedRevision });
  assert.equal(await submitQueuedAvailability(queuedAvailability), 'pending');
  assert.equal(fetch.mock.callCount(), 3);
});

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

test('planner queue validation rejects malformed and unsupported records before replay', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ slot: {} }, { status: 201 }));
  const entry = { subject: 'subject-a', operationId: 'planner-operation', title: 'Walk',
    startsAt: '2026-12-01T09:00:00.000Z', endsAt: '2026-12-01T10:00:00.000Z', timeZone: 'UTC' };
  assert.equal(isValidQueuedPlannerOperation(entry), true);
  for (const invalid of [
    { ...entry, version: 2 },
    { ...entry, startsAt: 'not-a-date' },
    { ...entry, endsAt: entry.startsAt },
    { ...entry, timeZone: 'Not/AZone' },
    { ...entry, title: '' },
    { ...entry, lat: 45 },
    { ...entry, lat: 45, lng: 12, customActivityId: 'private-activity' },
    { ...entry, kind: 'edit', version: 1, slotId: 'slot-a', expectedRevision: -1 },
    { ...entry, kind: 'complete', version: 2, slotId: 'slot-a', expectedRevision: 1 },
  ]) assert.equal(isValidQueuedPlannerOperation(invalid), false);
  assert.deepEqual(await submitQueuedPlannerSlot({ ...entry, version: 2 }), {
    conflict: 'This queued activity has an unsupported or invalid format. Discard it before making another change.', canRevise: false,
  });
  assert.equal(fetch.mock.callCount(), 0);

  const edit = { ...entry, kind: 'edit', version: 1, slotId: 'slot-a', expectedRevision: 4 };
  assert.equal(isValidQueuedPlannerOperation(edit), true);
  fetch.mock.mockImplementation(async (url, options) => {
    assert.equal(url, '/api/v1/planner/slots/slot-a');
    assert.equal(options.method, 'PATCH');
    assert.equal(options.headers['X-Escapade-Subject'], edit.subject);
    return Response.json({ slot: {} });
  });
  assert.equal(await submitQueuedPlannerSlot(edit), 'saved');
  assert.deepEqual(JSON.parse(fetch.mock.calls[0].arguments[1].body), {
    operationId: edit.operationId, expectedRevision: edit.expectedRevision, title: edit.title,
    startsAt: edit.startsAt, endsAt: edit.endsAt, timeZone: edit.timeZone,
  });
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
  assert.deepEqual(await submitQueuedPlannerSlot({ ...operation, version: 2 }), {
    conflict: 'This queued activity has an unsupported or invalid format. Discard it before making another change.', canRevise: false,
  });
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
