import assert from 'node:assert/strict';
import test from 'node:test';
import { searchGooglePlaces } from '../src/services/google-places.ts';

const near = { query: 'sushi open now', lat: 42.3314, lng: -83.0458, atVenue: true };
const full = {
  id: 'a', displayName: { text: 'Synthetic Sushi' }, primaryTypeDisplayName: { text: 'Sushi restaurant' }, formattedAddress: '1 Main St',
  location: { latitude: 42.3314, longitude: -83.0458 }, googleMapsUri: 'https://maps.google.com/?cid=1', websiteUri: 'javascript:alert(1)',
  nationalPhoneNumber: '(313) 555-0100', rating: 4.5, userRatingCount: 1200, priceLevel: 'PRICE_LEVEL_MODERATE',
  priceRange: { startPrice: { currencyCode: 'USD', units: '20' }, endPrice: { currencyCode: 'USD', units: '30' } }, businessStatus: 'OPERATIONAL',
  currentOpeningHours: { openNow: true, weekdayDescriptions: ['Monday: Closed'] }, editorialSummary: { text: 'Small counter.' },
  reservable: true, goodForChildren: false, attributions: [{ provider: 'Synthetic Guide', providerUri: 'https://guide.example/' }],
};

test('a search asks Google once, without caching, and keeps every detail', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async (target, options) => {
    assert.equal(target, 'https://places.googleapis.com/v1/places:searchText');
    assert.equal(options.cache, 'no-store');
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers['X-Goog-Api-Key'], 'fixture-key');
    const body = JSON.parse(options.body);
    assert.equal(body.openNow, true);
    assert.equal(body.locationBias.circle.radius, 1500);
    return Response.json({ places: [full, { ...full, id: 'closed', businessStatus: 'CLOSED_PERMANENTLY' }, { ...full, id: 'unlinked', googleMapsUri: undefined }] });
  });
  assert.deepEqual(await searchGooglePlaces(near, 'fixture-key'), [{
    id: 'a', name: 'Synthetic Sushi', type: 'Sushi restaurant', address: '1 Main St', mapsUrl: 'https://maps.google.com/?cid=1', website: null,
    phone: '(313) 555-0100', rating: 4.5, ratingCount: 1200, price: '$20–$30', openNow: true, hours: ['Monday: Closed'], summary: 'Small counter.',
    features: ['Takes reservations'], miles: 0, sources: [{ name: 'Synthetic Guide', url: 'https://guide.example/' }],
  }]);
  assert.equal(fetch.mock.callCount(), 1);
});

test('missing details stay empty, and a refusal is an error rather than no places', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ places: [
    { id: 'b', displayName: { text: 'Bare' }, googleMapsUri: 'https://maps.google.com/?cid=2', priceLevel: 'PRICE_LEVEL_EXPENSIVE' }] }));
  const [bare] = await searchGooglePlaces(near, 'fixture-key');
  assert.deepEqual([bare.rating, bare.openNow, bare.miles, bare.price, bare.features], [null, null, null, '$$$', []]);
  fetch.mock.mockImplementation(async () => Response.json({}));
  assert.deepEqual(await searchGooglePlaces(near, 'fixture-key'), []);
  fetch.mock.mockImplementation(async () => new Response('', { status: 429 }));
  await assert.rejects(searchGooglePlaces(near, 'fixture-key'), /429/);
});
