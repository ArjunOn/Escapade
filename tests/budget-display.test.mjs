import assert from 'node:assert/strict';
import test from 'node:test';
import { usdInputToMinor, formatLedgerAmount } from '../src/lib/budget-display.ts';

test('USD form values convert exactly and stay within the database range', () => {
  assert.equal(usdInputToMinor(' 90071992547409.93 '), '9007199254740993');
  assert.equal(usdInputToMinor('1.2'), '120');
  assert.equal(usdInputToMinor('0'), '0');
  assert.equal(usdInputToMinor('92233720368547758.07'), '9223372036854775807');
  for (const value of ['-2', '1e2', '0.001', '', '92233720368547758.08']) {
    assert.equal(usdInputToMinor(value), null);
  }
});

test('ledger formatting displays negative, sub-dollar, and large values without rounding', () => {
  assert.equal(formatLedgerAmount('-9', 'USD'), '-$0.09');
  assert.equal(formatLedgerAmount('0', 'USD'), '$0.00');
  assert.equal(formatLedgerAmount('9007199254740993', 'USD'), '$90071992547409.93');
  assert.equal(formatLedgerAmount('125', 'JPY'), '125 JPY minor units');
});
