import assert from 'node:assert/strict';
import test from 'node:test';

test('legacy storage retains activities but removes credentials and the persisted session', async () => {
  const email = 'legacy@example.test';
  const userProfile = { email, name: 'Legacy', password: 'synthetic-test-password' };
  const activities = [{ id: 'activity-1' }];
  let stored = JSON.stringify({
    version: 0,
    state: { currentUserEmail: email, userProfile, activities, accounts: { [email]: { userProfile, activities } } },
  });

  globalThis.localStorage = {
    getItem: () => stored,
    setItem: (_key, value) => { stored = value; },
  };

  try {
    const { useAppStore } = await import('../src/lib/store.ts');
    const state = useAppStore.getState();
    assert.equal(state.currentUserEmail, null);
    assert.equal(state.userProfile, null);
    assert.deepEqual(state.activities, []);
    assert.equal(state.login, undefined);
    assert.equal(state.signup, undefined);
    const persisted = JSON.parse(stored).state;
    assert.deepEqual(persisted.accounts[email].activities, activities);
    assert.equal(persisted.accounts[email].userProfile.password, undefined);
    assert.equal(persisted.currentUserEmail, undefined);
    assert.equal(persisted.userProfile, undefined);
    state.setAuthUser(email);
    assert.deepEqual(useAppStore.getState().activities, activities);
    assert.equal(JSON.parse(stored).state.currentUserEmail, undefined);
  } finally {
    delete globalThis.localStorage;
  }
});
