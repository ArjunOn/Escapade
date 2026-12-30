import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchLocalFeedEvents, mapLocalFeedEvent, withoutListedShows } from '../src/services/local-feed-service.ts';

const feed = { host: 'hall.test', name: 'Fixture Hall', address: '1 Main St', city: 'Detroit', lat: 42.3, lng: -83, category: 'Music', page: '/shows', eventPath: '/show/' };
const day = offset => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const markup = (...nodes) => nodes.map(node => `<script type="application/ld+json">${JSON.stringify(node)}</script>`).join('');
const show = (name, date, more = {}) => ({ '@type': 'MusicEvent', name, startDate: date, ...more });
const page = (t, pages) => t.mock.method(globalThis, 'fetch', async (target, options) => {
  assert.equal(options.redirect, 'error');
  const { host, pathname } = new URL(target);
  assert.equal(host, 'hall.test');
  return pathname in pages ? new Response(pages[pathname]) : new Response('', { status: 500 });
});

test('a venue without a feed is read from its own event pages', async t => {
  const fetch = page(t, {
    '/shows': '<a href="/show/trio">Trio</a> <a href="/show/trio#map">again</a> <a href="https://elsewhere.test/show/x">other</a> <a href="/about">About</a>'
      + '<a href="/show/run">Run</a> <a href="/show/broken">Broken</a> <a href="/show/past">Past</a> <a href="/show/day">All day</a> <a href="/show/off">Off</a> <a href="/show/away">Away</a>',
    // The clock time is right and the offset is wrong, as on real sites.
    '/show/trio': '<!-- squarespace --><meta property="og:image" content="http://img.test/a.jpg">' + markup({ '@graph': [show('Trio &amp; Friends — Fixture Hall', day(10) + 'T19:30:00-0900', {
      endDate: day(10) + 'T21:00:00-0900', description: '&lt;p&gt;It\\\'s jazz.&lt;/p&gt;\\n', offers: [{ price: 12.5, priceCurrency: 'USD' }, { price: '20' }],
      location: { name: 'Small Room', address: { streetAddress: '2 Side St', addressLocality: 'Detroit' } } })] }),
    '/show/run': '<script type="application/ld+json">{broken</script>' + markup(show('Long run', day(5) + 'T20:00:00-05:00', { endDate: day(9) + 'T22:00:00-05:00', url: 'https://tickets.test/run' })),
    '/show/past': markup(show('Past', '2020-01-01T20:00:00-05:00')),
    '/show/day': markup(show('All day', day(5))),
    '/show/off': markup(show('Off', day(6) + 'T20:00:00-05:00', { eventStatus: 'https://schema.org/EventCancelled', isAccessibleForFree: true })),
    '/show/away': markup(show('Away', day(6) + 'T20:00:00-05:00', { location: { address: '5 Far Rd, Chicago, IL' } })),
  });
  const events = (await fetchLocalFeedEvents(feed, 60)).map(event => mapLocalFeedEvent(event, feed));
  assert.equal(fetch.mock.callCount(), 8);
  assert.deepEqual(events.map(event => event.title), ['Long run', 'Off', 'Trio & Friends']);
  const [run, off, trio] = events;
  assert.deepEqual([run.url, run.endDateTime, run.costMaxMinor], ['https://hall.test/show/run', null, null]);
  assert.deepEqual([off.status, off.isFree], ['cancelled', true]);
  assert.equal(trio.startDateTime.toLocaleString('en-US', { timeZone: 'America/Detroit', timeStyle: 'short' }), '7:30 PM');
  assert.equal(trio.endDateTime - trio.startDateTime, 5_400_000);
  assert.deepEqual([trio.sourceId, trio.description, trio.imageUrl, trio.costMinor, trio.costMaxMinor], ['/show/trio', "It's jazz.", 'https://img.test/a.jpg', 1250n, 2000n]);
  assert.deepEqual([trio.locationName, trio.address], ['Small Room', '2 Side St']);
});

test('a site that asks for a delay is read one page at a time, up to a limit', async t => {
  const links = Array.from({ length: 20 }, (_, index) => `/show/${index}`);
  const fetch = page(t, { '/shows': links.map(link => `<a href="${link}">x</a>`).join(''), ...Object.fromEntries(links.map(link => [link, markup(show(link, day(5) + 'T20:00:00-05:00'))])) });
  const waits = [];
  t.mock.method(globalThis, 'setTimeout', (done, ms) => { waits.push(ms); queueMicrotask(done); });
  assert.equal((await fetchLocalFeedEvents({ ...feed, crawlDelaySeconds: 10 }, 60)).length, 15);
  assert.deepEqual(waits, Array(15).fill(10_000));
  assert.equal(fetch.mock.callCount(), 16);
});

test('a site that no longer lists anything is an error, and an oversized page is refused', async t => {
  const fetch = page(t, { '/shows': '<p>New site</p>' });
  await assert.rejects(fetchLocalFeedEvents(feed, 60));
  fetch.mock.mockImplementation(async () => new Response(markup(show('Big', day(5) + 'T20:00:00-05:00', { url: 'https://hall.test/show/big' })) + 'x'.repeat(3 * 1024 * 1024)));
  await assert.rejects(fetchLocalFeedEvents(feed, 60));
});

test('a show already listed under the same name and time is left out', () => {
  const event = { id: 1, title: 'The Band: Live!', utc_start_date: '2027-01-02 00:30:00' };
  const at = title => [{ title, startDateTime: new Date('2027-01-02T00:30:00Z') }];
  assert.deepEqual(withoutListedShows([event], at('The Band - LIVE')), []);
  assert.equal(withoutListedShows([event], at('Another Band')).length, 1);
  assert.equal(withoutListedShows([{ ...event, utc_start_date: '2027-01-03 00:30:00' }], at('The Band: Live!')).length, 1);
});
