import assert from 'node:assert/strict';
import test from 'node:test';
import { splitExpenseEqually } from '../src/lib/expense-split.ts';

test('equal allocation conserves the sum and differs by at most one minor unit', () => {
  for (const amount of ['1', '25', '100', '9007199254740993', '9223372036854775807']) {
    for (let people = 2; people <= 100; people++) {
      const result = splitExpenseEqually(amount, people);
      assert.equal(result.baseCount + result.extraCount, people);
      assert.equal(BigInt(result.baseMinor) * BigInt(result.baseCount) +
        BigInt(result.extraMinor) * BigInt(result.extraCount), BigInt(amount));
      assert.equal(BigInt(result.extraMinor) - BigInt(result.baseMinor), 1n);
    }
  }
  assert.deepEqual(splitExpenseEqually('25', 3), { baseMinor: '8', extraMinor: '9', baseCount: 2, extraCount: 1 });
});

test('equal allocation rejects invalid counts and amounts', () => {
  for (const people of [1, 101, 2.5, Infinity]) assert.equal(splitExpenseEqually('25', people), null);
  for (const amount of ['0', '-1', '1.5', '9223372036854775808']) assert.equal(splitExpenseEqually(amount, 2), null);
});
