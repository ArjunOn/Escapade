import assert from 'node:assert/strict';
import test from 'node:test';
import { listUpcomingActivities, validateActivitySlot } from '../src/lib/planner-schedule.ts';

test('planner uses half-open intervals, including across midnight', () => {
  const booked = [{ date: '2026-12-01', startTime: '23:30', durationMinutes: 90 }];
  assert.match(validateActivitySlot({ date: '2026-12-02', startTime: '00:59' }, booked), /overlap/);
  assert.equal(validateActivitySlot({ date: '2026-12-02', startTime: '01:00' }, booked), null);
  assert.equal(validateActivitySlot({ date: '2026-12-01', startTime: '22:30' }, booked), null);
});

test('planner rejects invalid new slots and keeps reading legacy records', () => {
  const slot = { date: '2026-12-01', startTime: '10:00' };
  for (const patch of [{ date: '2026-02-29' }, { startTime: '24:00' }, { durationMinutes: 0 },
    { durationMinutes: 1.5 }, { durationMinutes: Infinity }]) {
    assert.match(validateActivitySlot({ ...slot, ...patch }, []), /valid/);
  }
  assert.match(validateActivitySlot({ ...slot, startTime: '10:59' }, [slot]), /overlap/);
  assert.equal(validateActivitySlot({ ...slot, startTime: '11:00' }, [slot]), null);
});

test('rejected catalog activity leaves the planner and expense list untouched', async () => {
  globalThis.localStorage = { getItem: () => null, setItem: () => {} };
  try {
    const { useAppStore } = await import('../src/lib/store.ts');
    const store = useAppStore.getState();
    store.setAuthUser('subject-planner', 'planner@example.test');
    const event = { title: 'Example', category: 'Events', date: '2026-12-01', time: '10:00', location: 'Local' };
    store.initializeEvent({ ...event, id: 'first', cost: 0 });
    store.initializeEvent({ ...event, id: 'second', cost: 20 });
    assert.equal(useAppStore.getState().activities.length, 1);
    assert.deepEqual(useAppStore.getState().expenses, []);
    assert.deepEqual(useAppStore.getState().initializedEventIds, ['first']);
  } finally {
    delete globalThis.localStorage;
  }
});

test('booking records a linked expense in one store update and removing the slot preserves the expense', async () => {
  const { useAppStore } = await import('../src/lib/store.ts');
  const store = useAppStore.getState();
  store.setAuthUser('subject-settlement', 'settlement@example.test');
  const activity = { id: 'booking', title: 'Show', category: 'Events', cost: 12.34,
    date: '2026-12-03', startTime: '12:00', completed: false };
  let updates = 0;
  const unsubscribe = useAppStore.subscribe(() => { updates += 1; });
  try {
    assert.equal(store.addActivity(activity, activity.title), null);
    const { activities, expenses, accounts } = useAppStore.getState();
    assert.equal(updates, 1);
    assert.equal(expenses[0].amount, 12.34);
    assert.equal(activities[0].expenseId, expenses[0].id);
    assert.deepEqual(accounts['subject-settlement'].expenses, expenses);
    store.removeActivity(activity.id);
    assert.equal(useAppStore.getState().activities.length, 0);
    assert.deepEqual(useAppStore.getState().expenses, expenses);
  } finally {
    unsubscribe();
  }
});

test('planner ledger links survive account switches without appearing in another account', async () => {
  const { useAppStore } = await import('../src/lib/store.ts');
  const store = useAppStore.getState();
  store.setAuthUser('subject-link-a', 'link-a@example.test');
  const activity = { id: 'link-item', title: 'Show', category: 'Events', cost: 5,
    date: '2026-12-03', startTime: '12:00', completed: false };
  assert.equal(store.addActivity(activity), null);
  const link = { periodId: 'period', amountMinor: '500', commitmentId: 'commitment',
    settlementAt: '2026-12-03T00:00:00.000Z' };
  store.linkActivityBudget(activity.id, link);
  store.setAuthUser('subject-link-b', 'link-b@example.test');
  assert.deepEqual(useAppStore.getState().activities, []);
  store.linkActivityBudget(activity.id, { ...link, settled: true });
  store.setAuthUser('subject-link-a', 'link-a@example.test');
  assert.deepEqual(useAppStore.getState().activities[0].budgetLink, link);
});

test('dashboard schedule selects upcoming unfinished activities in the current week in chronological order', () => {
  const activity = (id, date, startTime, completed = false) => ({ id, date, startTime, completed });
  const activities = [
    activity('later', '2026-12-06', '09:00'), activity('earlier', '2026-12-04', '13:30'),
    activity('past', '2026-12-04', '09:00'), activity('next-week', '2026-12-07', '00:00'),
    activity('done', '2026-12-05', '10:00', true), activity('bad-date', '2026-11-31', '00:00'),
  ];
  const week = { from: new Date(2026, 10, 30), to: new Date(2026, 11, 7) };
  const result = listUpcomingActivities(activities, week, new Date(2026, 11, 4, 12, 0));
  assert.deepEqual(result.map(row => row.id), ['earlier', 'later']);
});
