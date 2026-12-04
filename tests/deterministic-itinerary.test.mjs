import assert from 'node:assert/strict';
import test from 'node:test';
import { renderItinerary, selectItinerary } from '../src/lib/deterministic-itinerary.ts';

const event = (title, start, end, cost, extra = {}) => ({
  title, startDateTime: '2026-12-05T' + start + ':00.000Z',
  endDateTime: '2026-12-05T' + end + ':00.000Z', cost, currency: 'USD', ...extra,
});
const now = new Date('2026-12-05T09:00:00Z');

test('the draft excludes occupied, overlapping, unpriced and unaffordable events', () => {
  const events = [
    event('Booked', '10:00', '11:00', 0),
    event('Priced range', '12:00', '13:00', 0.1, { costMax: 0.4 }),
    event('Foreign', '12:00', '13:00', 0.1, { currency: 'EUR' }),
    event('First', '11:00', '12:00', 0.1),
    event('Overlap', '11:15', '11:45', 0),
    event('Second', '12:00', '13:00', 0.2),
    event('Extra', '13:00', '14:00', 0.01),
    event('No end', '13:00', '14:00', 0, { endDateTime: null }),
    event('No price', '13:00', '14:00', null),
  ];
  const result = selectItinerary(events, 0.3, [
    { startsAt: '2026-12-05T10:00:00.000Z', endsAt: '2026-12-05T11:00:00.000Z' },
  ], now);
  assert.deepEqual(result.items.map(item => item.title), ['First', 'Second']);
  assert.equal(result.totalMinor, '30');
  assert.match(renderItinerary(result), /2026-12-05 11:00/);
  assert.match(renderItinerary(result), /Estimated total: \$0\.30/);
  assert.doesNotMatch(renderItinerary(result), /Overlap|Booked|Extra/);
});

test('zero budget includes only verified zero-cost slots and keeps their real times', () => {
  const result = selectItinerary([
    event('Paid', '11:00', '12:00', 1, { isFree: true }),
    event('Unknown', '11:00', '12:00', 0),
    event('Free', '12:00', '13:00', 0, { isFree: true }),
    event('Past', '08:00', '09:00', 0),
  ], 0, [], now);
  assert.deepEqual(result.items.map(item => item.title), ['Free']);
  assert.equal(result.totalMinor, '0');
  assert.match(renderItinerary(selectItinerary([], 0, [], now)), /No recently checked catalog events/);
});

test('travel estimates reject close times at different venues in either candidate order', () => {
  const first = event('First venue', '10:00', '10:30', 1, { lat: 0, lng: 179.98 });
  const tight = event('Across the date line', '10:35', '10:45', 1, { lat: 0, lng: -179.98 });
  const enough = event('Later at the second venue', '10:55', '11:10', 1, { lat: 0, lng: -179.98 });
  const sameVenue = event('Same venue', '11:10', '11:15', 1, { lat: 0, lng: -179.98 });
  const virtual = event('Virtual', '11:15', '11:30', 1, { lat: 60, lng: 50, isVirtual: true });
  assert.deepEqual(selectItinerary([first, tight, enough, sameVenue, virtual], 10, [], now).items.map(item => item.title),
    ['First venue', 'Later at the second venue', 'Same venue', 'Virtual']);
  assert.deepEqual(selectItinerary([tight, first], 10, [], now).items.map(item => item.title), ['Across the date line']);
});

test('synced remaining balances are exact minor units and overdrawn periods allow only free events', () => {
  const events = [event('One cent', '11:00', '12:00', 0.01), event('Free', '12:00', '13:00', 0, { isFree: true })];
  assert.equal(selectItinerary(events, '1', [], now).totalMinor, '1');
  assert.deepEqual(selectItinerary(events, '-1', [], now).items.map(item => item.title), ['Free']);
});
