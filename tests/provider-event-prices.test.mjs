import assert from 'node:assert/strict';
import test from 'node:test';
import { mapEventbriteToExternalEvent } from '../src/services/eventbrite-service.ts';
import { mapTicketmasterToExternalEvent } from '../src/services/ticketmaster-service.ts';

test('provider records with missing or malformed prices are never marked free', () => {
  const utc = '2031-01-01T10:00:00.000Z';
  const eventbrite = { id: 'eb', name: { text: 'Fixture' }, start: { utc } };
  const ticketmaster = { id: 'tm', name: 'Fixture', dates: { start: { dateTime: utc }, status: { code: 'onsale' } } };
  assert.equal(mapEventbriteToExternalEvent(eventbrite).isFree, false);
  assert.equal(mapEventbriteToExternalEvent({ ...eventbrite, is_free: true }).isFree, true);
  const malformed = mapEventbriteToExternalEvent({ ...eventbrite, ticket_availability: {
    minimum_ticket_price: { major_value: '0junk', currency: 'USD' },
    maximum_ticket_price: { major_value: '0', currency: 'USD' },
  } });
  assert.equal(malformed.costMax, null);
  assert.equal(malformed.isFree, false);
  assert.equal(mapTicketmasterToExternalEvent(ticketmaster).isFree, false);
  assert.equal(mapTicketmasterToExternalEvent({ ...ticketmaster, priceRanges: [{ min: 0, max: 25, currency: 'USD' }] }).isFree, false);
  assert.equal(mapTicketmasterToExternalEvent({ ...ticketmaster, priceRanges: [{ min: 0, max: 0, currency: 'USD' }] }).isFree, true);
});

test('provider catalog times require explicit offsets and an ordered window', () => {
  const ticketmaster = { id: 'tm', name: 'Fixture', dates: { start: {}, status: { code: 'onsale' } } };
  assert.equal(mapTicketmasterToExternalEvent({ ...ticketmaster, dates: {
    ...ticketmaster.dates, start: { localDate: '2031-11-02', localTime: '01:30:00' },
  } }), null);
  const eventbrite = { id: 'eb', name: { text: 'Fixture' } };
  assert.equal(mapEventbriteToExternalEvent({ ...eventbrite, start: { utc: '2031-02-30T10:00:00Z' } }), null);
  assert.equal(mapEventbriteToExternalEvent({ ...eventbrite, start: { utc: '2031-01-01T10:00:00' } }), null);
  const start = { utc: '2031-01-01T10:00:00-05:00' };
  assert.equal(mapEventbriteToExternalEvent({ ...eventbrite, start, end: { utc: '2031-01-01T14:59:59Z' } }), null);
  const mapped = mapEventbriteToExternalEvent({ ...eventbrite, start, end: { utc: '2031-01-01T16:00:00Z' } });
  assert.equal(mapped.startDateTime.toISOString(), '2031-01-01T15:00:00.000Z');
  assert.equal(mapped.endDateTime.toISOString(), '2031-01-01T16:00:00.000Z');
  assert.equal(mapEventbriteToExternalEvent({ ...eventbrite, start }).endDateTime, null);
});
