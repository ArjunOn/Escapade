import assert from 'node:assert/strict';
import test from 'node:test';
import { amountInputToMinor, usdInputToMinor, formatLedgerAmount, minorToAmountInput } from '../src/lib/budget-display.ts';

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
  assert.equal(formatLedgerAmount('125', 'JPY'), '125 JPY');
  assert.equal(formatLedgerAmount('125', 'ZZZ'), '125 ZZZ minor units');
});

test('currency precision handles whole and three-decimal amounts without converting currencies', () => {
  assert.equal(amountInputToMinor('9223372036854775807', 'JPY'), '9223372036854775807');
  assert.equal(amountInputToMinor('1.1', 'JPY'), null);
  assert.equal(amountInputToMinor('9007199254740.993', 'KWD'), '9007199254740993');
  assert.equal(minorToAmountInput('7', 'KWD'), '0.007');
  assert.equal(formatLedgerAmount('-7', 'KWD'), '-0.007 KWD');
  assert.equal(amountInputToMinor('1.0001', 'KWD'), null);
  assert.equal(amountInputToMinor('12', 'ZZZ'), null);
});

test('locale formatting preserves exact minor units, currency precision and native digits', () => {
  assert.equal(formatLedgerAmount('9007199254740993', 'USD', 'en-US'), '$90,071,992,547,409.93');
  assert.equal(formatLedgerAmount('-9', 'EUR', 'de-DE'), '-0,09\u00a0€');
  assert.equal(formatLedgerAmount('125', 'JPY', 'ja-JP'), '￥125');
  assert.match(formatLedgerAmount('-7', 'KWD', 'ar-KW-u-nu-arab'), /٠٫٠٠٧/);
  assert.equal(formatLedgerAmount('125', 'ZZZ', 'de-DE'), '125 ZZZ minor units');
});
