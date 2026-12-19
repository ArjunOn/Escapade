import assert from 'node:assert/strict';
import test from 'node:test';
import { readBrowserAccountExport } from '../src/lib/browser-account-export.ts';

const subject = 'synthetic-export-owner';
const verifiedEmail = 'owner@example.test';

function localData(prefix, count) {
  return {
    userProfile: {
      name: 'Synthetic Owner', email: verifiedEmail, preferences: [], vibes: [], budgetTier: 'moderate',
      location: '', lat: null, lng: null, bio: '', onboardingCompleted: true, password: 'must-not-export',
    },
    activities: Array.from({ length: count }, (_, index) => ({ id: `${prefix}-activity-${index}`, title: 'Synthetic activity' })),
    expenses: [], journalEntries: [], weeklySavingsGoal: 0, history: [], availabilityWindows: [], savedEventIds: [],
  };
}

test('browser archive includes every large local collection and queued change without identity fields', async () => {
  const account = localData('current', 1001);
  const legacy = localData('legacy', 1001);
  const legacyAccounts = { [verifiedEmail]: legacy, 'other@example.test': localData('other', 1) };
  const state = { currentSubject: subject, accounts: { [subject]: account }, legacyAccounts };
  const queued = Array.from({ length: 1001 }, (_, index) => ({
    kind: 'create', version: 1, subject, operationId: `offline-${index}`, title: 'Synthetic queued activity',
  }));
  let queueReads = 0;
  const archive = await readBrowserAccountExport(() => state, subject, verifiedEmail, async requestedSubject => {
    queueReads++;
    assert.equal(requestedSubject, subject);
    return queued;
  });

  assert.equal(queueReads, 1);
  assert.equal(archive.local.activities.length, 1001);
  assert.equal(archive.legacy.length, 1);
  assert.equal(archive.legacy[0].activities.length, 1001);
  assert.equal(archive.pendingChanges.length, 1001);
  assert.ok(archive.pendingChanges.every(row => !('subject' in row)));
  assert.doesNotMatch(JSON.stringify(archive), /must-not-export|other@example\.test/);
});

test('browser archive aborts if the local account changes while queued operations are read', async () => {
  const initialAccount = localData('before', 1);
  let state = { currentSubject: subject, accounts: { [subject]: initialAccount }, legacyAccounts: {} };
  const archive = await readBrowserAccountExport(() => state, subject, verifiedEmail, async () => {
    state = { ...state, accounts: { [subject]: localData('after', 1) } };
    return [];
  });
  assert.equal(archive, null);
});

