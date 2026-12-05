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
