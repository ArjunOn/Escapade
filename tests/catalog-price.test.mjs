import assert from 'node:assert/strict';
import test from 'node:test';
import { catalogPriceToMinor, compareCatalogPrices, formatCatalogPrice } from '../src/lib/catalog-price.ts';

test('catalog prices display the listed currency and distinguish absent prices from free events', () => {
  const price = options => formatCatalogPrice({ cost: 0, isFree: false, ...options }, 'en-US').replaceAll('\u00a0', ' ');
  assert.equal(price({ isFree: true }), 'Free');
  assert.equal(price({}), 'Price unavailable');
  assert.equal(price({ currency: 'JPY', cost: 1250 }), 'JPY 1,250');
  assert.equal(price({ currency: 'USD', cost: 12, costMax: 12 }), 'USD 12.00');
  assert.match(price({ currency: 'EUR', cost: 12, costMax: 15 }), /EUR.*12\.00.*15\.00/);
  assert.equal(price({ currency: 'EUR', costMax: 20 }), 'Up to EUR 20.00');
  assert.equal(price({ currency: 'EUR', cost: 20, costMax: 10 }), 'Price unavailable');
  assert.equal(price({ currency: 'none', cost: 20 }), 'Price unavailable');
  assert.equal(price({ currency: 'USD', cost: 1.005 }), 'Price unavailable');
  assert.equal(price({ currency: 'USD', cost: 1.01 }), 'USD 1.01');
  assert.equal(formatCatalogPrice({ costMinor: '1234', costMaxMinor: null, currency: 'USD', isFree: false }, 'en-US')
    .replaceAll('\u00a0', ' '), 'USD 12.34');
});

test('catalog prices normalize to exact currency minor units and reject excess precision', () => {
  assert.equal(catalogPriceToMinor(12.34, 'USD'), '1234');
  assert.equal(catalogPriceToMinor(1250, 'JPY'), '1250');
  assert.equal(catalogPriceToMinor(1.234, 'KWD'), '1234');
  assert.equal(catalogPriceToMinor(1.005, 'USD'), null);
  assert.equal(catalogPriceToMinor(-1, 'USD'), null);
  assert.equal(catalogPriceToMinor(12.34, 'XXX'), null);
});

test('catalog price sorting compares exact range upper bounds only within the same currency', () => {
  const price = (id, costMinor, extra = {}) => ({ id, costMinor, costMaxMinor: null, currency: 'USD', isFree: false, ...extra });
  const rows = [price('over', '1001'), price('range', '500', { costMaxMinor: '1005' }),
    price('limit', '1000'), price('unknown', null, { costMinor: null })];
  assert.deepEqual(rows.slice().sort(compareCatalogPrices).map(event => event.id), ['limit', 'over', 'range', 'unknown']);
  assert.deepEqual(rows.slice().sort((a, b) => compareCatalogPrices(a, b, 'desc')).map(event => event.id),
    ['range', 'over', 'limit', 'unknown']);
  assert.ok(compareCatalogPrices(price('yen', '1250', { currency: 'JPY' }), price('usd', '1', { currency: 'USD' })) < 0);
});
