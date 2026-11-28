import assert from 'node:assert/strict';
import test from 'node:test';

test('legacy storage preserves data separately and keys active data to the auth subject', async () => {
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
    assert.equal(state.currentSubject, null);
    assert.equal(state.userProfile, null);
    assert.deepEqual(state.activities, []);
    assert.equal(state.login, undefined);
    assert.equal(state.signup, undefined);
    const persisted = JSON.parse(stored).state;
    assert.deepEqual(persisted.legacyAccounts[email].activities, activities);
    assert.equal(persisted.legacyAccounts[email].userProfile.password, undefined);
    assert.deepEqual(persisted.accounts, {});
    assert.equal(persisted.currentUserEmail, undefined);
    assert.equal(persisted.userProfile, undefined);
    state.setAuthUser('subject-a', email);
    assert.deepEqual(useAppStore.getState().activities, []);
    state.updateUserProfile({ location: 'Fixture City', lat: 10, lng: 20 });
    state.updateUserProfile({ location: 'Fixture City', name: 'Renamed' });
    assert.equal(useAppStore.getState().userProfile.lat, 10);
    state.updateUserProfile({ location: 'Different Fixture City' });
    const updatedProfile = JSON.parse(stored).state.accounts['subject-a'].userProfile;
    assert.equal(updatedProfile.location, 'Different Fixture City');
    assert.equal(updatedProfile.lat, undefined);
    assert.equal(updatedProfile.lng, undefined);
    state.setWeeklySavingsGoal(32);
    state.setAuthUser('subject-b', email);
    assert.equal(useAppStore.getState().weeklySavingsGoal, 0);
    state.setAuthUser('subject-a', 'renamed@example.test');
    assert.equal(useAppStore.getState().weeklySavingsGoal, 32);
    assert.equal(useAppStore.getState().userProfile.email, 'renamed@example.test');
    state.logout();
    assert.equal(useAppStore.getState().currentSubject, null);
    assert.equal(JSON.parse(stored).state.currentSubject, undefined);
    await useAppStore.persist.rehydrate();
    state.setAuthUser('subject-a', 'renamed@example.test');
    assert.equal(useAppStore.getState().weeklySavingsGoal, 32);

    state.logout();
    stored = JSON.stringify({ version: 1, state: { accounts: { [email]: { userProfile: { email }, activities } } } });
    await useAppStore.persist.rehydrate();
    state.setAuthUser('subject-a', email);
    assert.deepEqual(useAppStore.getState().activities, []);
    assert.deepEqual(JSON.parse(stored).state.legacyAccounts[email].activities, activities);
  } finally {
    delete globalThis.localStorage;
  }
});
