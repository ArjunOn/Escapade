import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_CATALOG_CENTER, readProfileCoordinates } from '../src/lib/catalog-location.ts';

test('a typed profile city without valid coordinates does not become a catalog location', () => {
  assert.equal(readProfileCoordinates({ location: 'Chicago, IL' }), null);
  assert.equal(readProfileCoordinates({ lat: 91, lng: 0 }), null);
  assert.equal(readProfileCoordinates({ lat: 0, lng: 181 }), null);
  assert.equal(readProfileCoordinates({ lat: Number.NaN, lng: 1 }), null);
});

test('valid zero and boundary coordinates are retained; missing coordinates use the curated center', () => {
  assert.deepEqual(readProfileCoordinates({ lat: 0, lng: 0 }), { lat: 0, lng: 0 });
  assert.deepEqual(readProfileCoordinates({ lat: 90, lng: -180 }), { lat: 90, lng: -180 });
  assert.deepEqual(DEFAULT_CATALOG_CENTER, { lat: 42.3314, lng: -83.0458 });
});
