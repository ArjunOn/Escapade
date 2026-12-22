import assert from 'node:assert/strict';
import test from 'node:test';
import { catalogCategory } from '../src/lib/catalog-category.ts';
import { fetchLocalFeedEvents, mapLocalFeedEvent, plainText } from '../src/services/local-feed-service.ts';
import { fetchTicketmasterEvents } from '../src/services/ticketmaster-service.ts';

const feed = { host: 'feed.test', name: 'Fixture Hall', address: '1 Main St', city: 'Detroit', lat: 42.3, lng: -83, category: 'Music' };
const listing = {
  id: 7, title: 'Trio &#038; <b>Friends</b>', url: 'https://feed.test/event/7', status: 'publish',
  utc_start_date: '2027-01-02 00:30:00', utc_end_date: '2027-01-02 02:30:00',
  cost: '$12.50 – $20', cost_details: { currency_code: 'USD', values: ['20', '12.50', '0'] }, categories: [], venue: [],
};

test('a feed listing becomes plain text with exact prices and the organisation as its place', () => {
  const event = mapLocalFeedEvent(listing, feed);
  assert.equal(event.title, 'Trio & Friends');
  assert.equal(event.startDateTime.toISOString(), '2027-01-02T00:30:00.000Z');
  assert.deepEqual([event.costMinor, event.costMaxMinor, event.isFree], [1250n, 2000n, false]);
  assert.deepEqual([event.locationName, event.address, event.lat, event.sourceName], ['Fixture Hall', '1 Main St', 42.3, 'feed.test']);
  assert.equal(event.category, 'Music');
});

test('a feed listing keeps its full text in paragraphs instead of the shortened excerpt', () => {
  const event = mapLocalFeedEvent({ ...listing, excerpt: 'Two sets&hellip;', description: '<p>Two sets of <b>jazz</b>.</p><p>Doors at 7.<br />All ages.</p>' }, feed);
  assert.equal(event.description, 'Two sets of jazz.\n\nDoors at 7.\n\nAll ages.');
  assert.equal(mapLocalFeedEvent({ ...listing, excerpt: 'Short', description: '[et_pb_row width="90%"]Long' }, feed).description, 'Short');
  assert.equal(mapLocalFeedEvent({ ...listing, description: '[et_pb_row width="90%"]<p>Long</p>[/et_pb_row]' }, feed).description, 'Long');
});

test('only a stated free price is free, and an unstated price stays unknown', () => {
  const free = mapLocalFeedEvent({ ...listing, cost: 'Free', cost_details: { currency_code: 'USD', values: ['0'] } }, feed);
  assert.deepEqual([free.costMinor, free.costMaxMinor, free.isFree], [0n, 0n, true]);
  const unknown = mapLocalFeedEvent({ ...listing, cost: '', cost_details: { currency_code: '', values: [] } }, feed);
  assert.deepEqual([unknown.costMaxMinor, unknown.isFree, unknown.currency], [null, false, 'USD']);
});

test('listings without a valid time or secure link are refused', () => {
  assert.equal(mapLocalFeedEvent({ ...listing, utc_start_date: 'soon' }, feed), null);
  assert.equal(mapLocalFeedEvent({ ...listing, url: 'javascript:alert(1)' }, feed), null);
  assert.equal(plainText('&#x3C;i&#x3E; &hellip; &bogus;'), '<i> … &bogus;');
});

test('a feed is read page by page without closures, meetings, other cities or endless repeats', async t => {
  const repeated = Array.from({ length: 5 }, (_, id) => ({ ...listing, id, title: 'Daily tour' }));
  const pages = [repeated, [
    listing, { ...listing, id: 8, title: 'Closed for the Holiday' }, { ...listing, id: 9, title: 'DDA Board of Directors Meeting' },
    { ...listing, id: 10, title: 'Elsewhere', venue: { city: 'Taylor' } },
  ]];
  const fetch = t.mock.method(globalThis, 'fetch', async (target, options) => {
    assert.equal(options.redirect, 'error');
    return Response.json({ events: pages[new URL(target).searchParams.get('page') - 1], total_pages: 2 });
  });
  assert.deepEqual((await fetchLocalFeedEvents(feed, 60)).map(event => event.id), [0, 1, 2, 7]);
  assert.equal(fetch.mock.callCount(), 2);
});

test('Ticketmaster results are read past the first page, without suite rentals', async t => {
  t.mock.method(globalThis, 'fetch', async target => {
    const page = Number(new URL(target).searchParams.get('page'));
    return Response.json({ _embedded: { events: [{ id: 'event-' + page, name: 'Concert' }, { id: 'suite-' + page, name: 'Fixture Arena Suite Rental' }] }, page: { totalPages: 3 } });
  });
  assert.equal((await fetchTicketmasterEvents({ apiKey: 'fixture-key' })).length, 3);
});

test('provider words map onto the categories Discover filters by', () => {
  assert.equal(catalogCategory(['Sports', 'Hockey']), 'Sports & Fitness');
  assert.equal(catalogCategory(['Arts & Theatre', 'Comedy']), 'Arts');
  assert.equal(catalogCategory(['Miscellaneous', undefined]), 'Community');
  assert.equal(catalogCategory(['Saturday Market']), 'Food & Drink');
});
