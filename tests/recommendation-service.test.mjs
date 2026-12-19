import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchAndScoreRecommendations } from '../src/services/recommendation-service.ts';

test('home ranking sends exact budget minor units and prefers synced labels', async (t) => {
  const events = ['art', 'jazz'].map(id => ({
    id, title: id, tags: [id], cost: '0.00', costMinor: '0', costMax: null, costMaxMinor: null,
    currency: 'USD', isFree: true, isVirtual: true,
    startDateTime: '2026-12-05T12:00:00Z',
  }));
  let preferences = { interests: ['jazz'], vibes: [] };
  let catalogUrl;
  t.mock.method(globalThis, 'fetch', async url => {
    if (url.includes('preferences')) return Response.json({ preferences });
    catalogUrl = new URL(url, 'http://localhost');
    return Response.json({ events });
  });
  const params = { subject: 'synthetic', userPreferences: ['art'], userVibes: [],
    weeklyBudgetRemainingMinor: '125', availabilityWindows: [] };
  assert.equal((await fetchAndScoreRecommendations(params, 1))[0].id, 'jazz');
  assert.equal(catalogUrl.searchParams.get('maxCostMinor'), '125');
  assert.equal(catalogUrl.searchParams.has('maxCost'), false);
  preferences = { interests: [], vibes: [] };
  const [neutral] = await fetchAndScoreRecommendations(params, 1);
  assert.deepEqual(neutral.matchedTags, []);
  preferences = null;
  assert.deepEqual((await fetchAndScoreRecommendations(params, 1))[0].matchedTags, ['art']);
});
