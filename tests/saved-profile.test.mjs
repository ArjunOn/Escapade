import assert from 'node:assert/strict';
import test from 'node:test';
import { readSavedProfile, toSavedProfile } from '../src/lib/saved-profile.ts';

test('onboarding answers saved with the account fill a new browser and never replace local answers', async t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  t.after(() => original ? Object.defineProperty(globalThis, 'localStorage', original) : delete globalThis.localStorage);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => null, setItem: () => {}, removeItem: () => {} } });
  const { useAppStore } = await import('../src/lib/store.ts?saved-profile');
  const store = useAppStore.getState();
  const saved = readSavedProfile({
    profile: { name: 'Sam', vibes: ['Outdoor', 7], preferences: ['Jazz'], budgetTier: 'luxury', location: 'Chicago, Illinois', lat: 41.9, lng: -87.6, onboardingCompleted: true },
    weeklyBudget: 200,
  });
  assert.deepEqual(saved.profile.vibes, ['Outdoor']);

  store.setAuthUser('new-browser', 'sam@example.test', 'Sam', saved);
  assert.equal(useAppStore.getState().userProfile.onboardingCompleted, true);
  assert.equal(useAppStore.getState().weeklySavingsGoal, 200);
  assert.deepEqual(toSavedProfile(useAppStore.getState()), saved);

  store.setAuthUser('unfinished', 'sam@example.test', 'Sam');
  assert.equal(toSavedProfile(useAppStore.getState()), null);
  store.setAuthUser('unfinished', 'sam@example.test', 'Sam', saved);
  assert.equal(useAppStore.getState().accounts.unfinished.weeklySavingsGoal, 200);
  assert.equal(useAppStore.getState().userProfile.location, 'Chicago, Illinois');

  store.updateUserProfile({ location: 'Nashville, Tennessee', lat: 36.2, lng: -86.8 });
  store.setAuthUser('unfinished', 'sam@example.test', 'Sam', saved);
  assert.equal(useAppStore.getState().userProfile.location, 'Nashville, Tennessee');
});

test('missing, unfinished or malformed saved answers are refused or cleaned', () => {
  for (const value of [undefined, null, 'x', {}, { profile: null }, { profile: { name: 'Sam' } }, { profile: { name: ' ', onboardingCompleted: true } }]) {
    assert.equal(readSavedProfile(value), null);
  }
  const { profile, weeklyBudget } = readSavedProfile({
    profile: { name: 'Sam', vibes: 'Outdoor', budgetTier: 'gold', lat: 400, lng: 10, onboardingCompleted: true }, weeklyBudget: -5 });
  assert.deepEqual([profile.vibes, profile.budgetTier, profile.lat, profile.lng, weeklyBudget], [[], 'moderate', undefined, undefined, 0]);
});
