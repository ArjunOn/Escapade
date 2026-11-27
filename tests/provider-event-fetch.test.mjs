import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchEventbriteEvents } from '../src/services/eventbrite-service.ts';
import { fetchTicketmasterEvents } from '../src/services/ticketmaster-service.ts';

test('configured adapters fetch with a deadline, no cache and no redirects', async t => {
  const cases = [
    [fetchEventbriteEvents, 'https://www.eventbriteapi.com', { events: [{ id: 'fixture-a' }] }, 'fixture-a'],
    [fetchTicketmasterEvents, 'https://app.ticketmaster.com', { _embedded: { events: [{ id: 'fixture-b' }] } }, 'fixture-b'],
  ];
  for (const [fetchEvents, origin, payload, id] of cases) {
    const fetch = t.mock.method(globalThis, 'fetch', async (target, options) => {
      const url = new URL(target);
      assert.equal(url.origin, origin);
      assert.equal(options.cache, 'no-store');
      assert.equal(options.redirect, 'error');
      assert.ok(options.signal instanceof AbortSignal);
      assert.equal(options.signal.aborted, false);
      if (id === 'fixture-a') {
        assert.equal(options.headers.Authorization, 'Bearer fixture-key');
        assert.equal(url.searchParams.get('location.latitude'), '0');
      } else {
        assert.equal(url.searchParams.get('apikey'), 'fixture-key');
        assert.equal(url.searchParams.get('latlong'), '0,0');
      }
      return Response.json(payload);
    });
    try {
      assert.deepEqual(await fetchEvents({ apiKey: 'fixture-key', latitude: 0, longitude: 0 }), [{ id }]);
      assert.equal(fetch.mock.callCount(), 1);
    } finally {
      fetch.mock.restore();
    }
  }
});

test('provider HTTP failures reject without exposing response bodies', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response('synthetic provider diagnostic', { status: 429 }));
  for (const fetchEvents of [fetchEventbriteEvents, fetchTicketmasterEvents]) {
    await assert.rejects(fetchEvents({ apiKey: 'fixture-key', latitude: 0, longitude: 0 }), error => {
      assert.match(error.message, /unsuccessful response/);
      assert.doesNotMatch(error.message, /fixture-key|synthetic provider diagnostic/);
      return true;
    });
  }
});
