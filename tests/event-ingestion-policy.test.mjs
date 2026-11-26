import assert from 'node:assert/strict';
import test from 'node:test';
import { canIngestEvents } from '../src/lib/event-ingestion-policy.ts';

test('event ingestion requires a configured secret and matching bearer token', () => {
  assert.equal(canIngestEvents(null, undefined), false);
  assert.equal(canIngestEvents('Bearer synthetic-operator-token', undefined), false);
  assert.equal(canIngestEvents(null, 'synthetic-operator-token'), false);
  assert.equal(canIngestEvents('synthetic-operator-token', 'synthetic-operator-token'), false);
  assert.equal(canIngestEvents('Bearer synthetic-operator-tokeN', 'synthetic-operator-token'), false);
  assert.equal(canIngestEvents('Bearer synthetic-operator-token', 'synthetic-operator-token'), true);
});
