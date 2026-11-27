import assert from 'node:assert/strict';
import test from 'node:test';
import { eventSourceLabel, eventSourceMessage, eventSourceStatus, safeEventUrl } from '../src/lib/event-source.ts';

test('source timestamps distinguish recent checks, stale records and unknown provenance', () => {
  const now = new Date('2026-11-26T15:00:00Z');
  assert.equal(eventSourceStatus('2026-11-25T15:00:00Z', now).freshness, 'recent');
  const stale = eventSourceStatus('2026-11-25T14:59:59Z', now);
  assert.equal(stale.freshness, 'stale');
  assert.match(eventSourceMessage(stale), /Confirm with source/);
  for (const value of [null, 'bad-date', '2026-11-26T15:00:01Z']) {
    assert.deepEqual(eventSourceStatus(value, now), { freshness: 'unknown', checkedAt: null });
  }
  assert.equal(eventSourceLabel('ticketmaster'), 'Ticketmaster');
  assert.equal(eventSourceLabel('constructor'), 'constructor');
});

test('catalog links require HTTPS and reject embedded credentials', () => {
  assert.equal(safeEventUrl('https://example.test/listing'), 'https://example.test/listing');
  for (const value of ['http://example.test', '//example.test', 'data:text/plain,fixture', 'https://name:password@example.test', 'bad-url']) {
    assert.equal(safeEventUrl(value), null);
  }
});
