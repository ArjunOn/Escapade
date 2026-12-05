import assert from 'node:assert/strict';
import test from 'node:test';
import { formatCatalogPrice } from '../src/lib/catalog-price.ts';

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
});
