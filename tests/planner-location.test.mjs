import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_CATALOG_CENTER } from '../src/lib/catalog-location.ts';
import { readPlannerLocation } from '../src/lib/planner-location.ts';

test('planner location defaults explicitly to the curated region when coordinates are omitted', () => {
  assert.deepEqual(readPlannerLocation({ message: 'Ideas?' }), {
    ok: true, coordinates: DEFAULT_CATALOG_CENTER, source: 'curated default region',
  });
});

test('planner location accepts only a complete valid coordinate pair', () => {
  assert.deepEqual(readPlannerLocation({ lat: 0, lng: -180 }), {
    ok: true, coordinates: { lat: 0, lng: -180 }, source: 'user coordinates',
  });
  assert.deepEqual(readPlannerLocation({ userLat: 42, userLng: -83 }), {
    ok: true, coordinates: { lat: 42, lng: -83 }, source: 'user coordinates',
  });
  for (const input of [
    { lat: 42 }, { lng: -83 }, { lat: null, lng: -83 }, { lat: 91, lng: 0 },
    { lat: 42, lng: Number.NaN }, { lat: '42', lng: -83 },
  ]) assert.deepEqual(readPlannerLocation(input), { ok: false });
});
