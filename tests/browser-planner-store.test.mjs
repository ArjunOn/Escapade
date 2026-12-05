import assert from 'node:assert/strict';
import test from 'node:test';

test('browser planner reconciliation preserves expenses and planning a mission adds no spending', async () => {
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: () => null, setItem() {}, removeItem() {} },
  });
  try {
    const { useAppStore } = await import('../src/lib/store.ts');
    const subject = 'fixture-account';
    const expenses = [{ id: 'old-expense', description: 'Mission: Past event', amount: 25,
      category: 'Events', date: '2026-12-01T12:00:00.000Z' }];
    const account = { activities: [], expenses, initializedEventIds: ['missing-listing'] };
    useAppStore.setState({ ...account, currentSubject: subject, accounts: { [subject]: account } });
    useAppStore.getState().syncStore();
    assert.deepEqual(useAppStore.getState().initializedEventIds, []);
    assert.deepEqual(useAppStore.getState().expenses, expenses);
    useAppStore.getState().initializeEvent({
      id: 'new-listing', title: 'Future event', date: '2030-12-10', time: '10:00', location: 'Synthetic venue',
      category: 'Events', cost: 30,
    });
    const state = useAppStore.getState();
    assert.deepEqual(state.initializedEventIds, ['new-listing']);
    assert.equal(state.activities[0].cost, 30);
    assert.deepEqual(state.accounts[subject].expenses, expenses);
    assert.deepEqual(state.expenses, expenses);
  } finally {
    if (previousStorage) Object.defineProperty(globalThis, 'localStorage', previousStorage);
    else delete globalThis.localStorage;
  }
});

test('archiving a browser week preserves other activities, expenses, and journal entries', async () => {
  const { useAppStore } = await import('../src/lib/store.ts');
  const subject = 'archive-fixture';
  const activity = date => ({ id: date, title: 'Walk', date, startTime: '10:00', cost: 0, originalEventId: date });
  const activities = ['2026-11-29', '2026-11-30', '2026-12-06', '2026-12-07'].map(activity);
  const expenses = [{ date: '2026-12-06T23:59:00', amount: 25 }, { date: '2026-12-07T00:00:00', amount: 99 }];
  const journalEntries = [{ id: 'saved-journal', content: 'Synthetic note' }];
  const account = { activities, expenses, journalEntries, history: [], initializedEventIds: activities.map(entry => entry.id) };
  useAppStore.setState({ ...account, currentSubject: subject, accounts: { [subject]: account } });
  const from = new Date(2026, 10, 30);
  const to = new Date(2026, 11, 7);
  assert.equal(useAppStore.getState().completeMission(from, to), true);
  assert.equal(useAppStore.getState().completeMission(from, to), false);
  const stored = useAppStore.getState().accounts[subject];
  assert.deepEqual(stored.activities, [activities[0], activities[3]]);
  assert.deepEqual(stored.initializedEventIds, [activities[0].id, activities[3].id]);
  assert.deepEqual(stored.expenses, expenses);
  assert.deepEqual(stored.journalEntries, journalEntries);
  assert.equal(stored.history.length, 1);
  assert.equal(stored.history[0].totalSpent, 25);
  assert.deepEqual(stored.history[0].archivedActivities, [activities[1], activities[2]]);
  assert.equal(stored.history[0].weekStartDate, '2026-11-30');
  const additional = { ...activity('2026-12-01'), title: 'Added after archiving' };
  assert.equal(useAppStore.getState().addActivity(additional), null);
  assert.equal(useAppStore.getState().completeMission(from, to), true);
  const updated = useAppStore.getState().accounts[subject];
  assert.equal(updated.history.length, 1);
  assert.equal(updated.history[0].id, stored.history[0].id);
  assert.equal(updated.history[0].activitiesCount, 3);
  assert.equal(updated.history[0].totalSpent, 25);
  assert.deepEqual(updated.history[0].archivedActivities, [activities[1], activities[2], additional]);
  assert.deepEqual(updated.expenses, expenses);
});
