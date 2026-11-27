import assert from 'node:assert/strict';
import test from 'node:test';
import { canIngestEvents, parseEventIngestionInput } from '../src/lib/event-ingestion-policy.ts';

test('event ingestion requires a configured secret and matching bearer token', () => {
  assert.equal(canIngestEvents(null, undefined), false);
  assert.equal(canIngestEvents('Bearer synthetic-operator-token', undefined), false);
  assert.equal(canIngestEvents(null, 'synthetic-operator-token'), false);
  assert.equal(canIngestEvents('synthetic-operator-token', 'synthetic-operator-token'), false);
  assert.equal(canIngestEvents('Bearer synthetic-operator-tokeN', 'synthetic-operator-token'), false);
  assert.equal(canIngestEvents('Bearer synthetic-operator-token', 'synthetic-operator-token'), true);
});

test('ingestion accepts defaults and bounded search overrides', () => {
  assert.deepEqual(parseEventIngestionInput({}), {
    latitude: 42.3314, longitude: -83.0458, city: 'Detroit', radiusMiles: 30, daysAhead: 14,
  });
  assert.deepEqual(parseEventIngestionInput({ lat: -90, lng: 180, city: ' City ', radiusMiles: 100, daysAhead: 90 }), {
    latitude: -90, longitude: 180, city: 'City', radiusMiles: 100, daysAhead: 90,
  });
  for (const body of [null, [], { lat: '42' }, { lng: Infinity }, { lat: 91 }, { lng: -181 },
    { city: '' }, { city: 'a'.repeat(121) }, { radiusMiles: 101 }, { radiusMiles: 1.5 },
    { daysAhead: 91 }, { daysAhead: 0 }, { unknown: true }]) {
    assert.equal(parseEventIngestionInput(body), null);
  }
});
