import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchAndScoreRecommendations } from '../src/services/recommendation-service.ts';

test('home ranking prefers synced labels, including explicitly empty saved preferences', async (t) => {
  const events = ['art', 'jazz'].map(id => ({
    id, title: id, tags: [id], cost: 0, currency: 'USD', isFree: true, isVirtual: true,
    startDateTime: '2026-12-05T12:00:00Z',
  }));
  let preferences = { interests: ['jazz'], vibes: [] };
  t.mock.method(globalThis, 'fetch', async url => Response.json(url.includes('preferences')
    ? { preferences } : { events }));
  const params = { userPreferences: ['art'], userVibes: [], weeklyBudgetRemaining: 0, availabilityWindows: [] };
  assert.equal((await fetchAndScoreRecommendations(params, 1))[0].id, 'jazz');
  preferences = { interests: [], vibes: [] };
  const [neutral] = await fetchAndScoreRecommendations(params, 1);
  assert.deepEqual(neutral.matchedTags, []);
  preferences = null;
  assert.deepEqual((await fetchAndScoreRecommendations(params, 1))[0].matchedTags, ['art']);
});
