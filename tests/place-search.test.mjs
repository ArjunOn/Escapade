import assert from 'node:assert/strict';
import test from 'node:test';
import { findPlace, isTimeZone, readStoredPlace, searchPlaces } from '../src/lib/place-search.ts';

const chicago = { id: 4887398, name: 'Chicago', latitude: 41.85, longitude: -87.65, timezone: 'America/Chicago',
  feature_code: 'PPLA2', country_code: 'US', country: 'United States', admin1: 'Illinois' };
const place = { id: 4887398, label: 'Chicago, Illinois', lat: 41.85, lng: -87.65, timeZone: 'America/Chicago' };

test('a search lists cities once each, names the country abroad and leaves out airports', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ results: [
    chicago, { ...chicago, id: 2 }, { ...chicago, id: 3, name: 'O’Hare', feature_code: 'AIRP' }, { ...chicago, id: 4, latitude: null },
    { ...chicago, id: 5, name: 'Toronto', admin1: 'Ontario', country_code: 'CA', country: 'Canada' },
  ] }));
  assert.deepEqual((await searchPlaces('chicago')).map(found => found.label), ['Chicago, Illinois', 'Toronto, Ontario, Canada']);
  assert.deepEqual((await searchPlaces('chicago'))[0], place);
});

test('a state typed without a comma is tried again with one', async t => {
  const names = [];
  t.mock.method(globalThis, 'fetch', async target => {
    names.push(new URL(target).searchParams.get('name'));
    return Response.json(names.length === 1 ? {} : { results: [chicago] });
  });
  assert.equal((await searchPlaces('Chicago IL')).length, 1);
  assert.deepEqual(names, ['Chicago IL', 'Chicago, IL']);
});

test('an unknown id is no place, and an outage is an error rather than no result', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('{}', { status: 400 }));
  assert.equal(await findPlace(1), null);
  fetch.mock.mockImplementation(async () => new Response('', { status: 500 }));
  await assert.rejects(findPlace(1));
  await assert.rejects(searchPlaces('Chicago'));
});

test('a damaged saved place is ignored', () => {
  assert.deepEqual(readStoredPlace(JSON.stringify(place)), place);
  for (const text of [null, '{', '[]', JSON.stringify({ ...place, lat: 91 }), JSON.stringify({ ...place, timeZone: 'Mars/Base' }),
    JSON.stringify({ ...place, id: '1' })]) assert.equal(readStoredPlace(text), null);
  assert.equal(isTimeZone(['UTC']), false);
});
