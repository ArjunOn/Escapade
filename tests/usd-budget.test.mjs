import assert from 'node:assert/strict';
import test from 'node:test';
import { sumUsd, summarizeUsdBudget } from '../src/lib/usd-budget.ts';

test('expense sums and remaining budget are calculated before converting back to dollars', () => {
  assert.equal(sumUsd([0.1, 0.2]), 0.3);
  assert.deepEqual(summarizeUsdBudget(0.8, [{ amount: 0.1 }, { amount: 0.2 }]), {
    totalSpent: 0.3, remaining: 0.5,
  });
  assert.deepEqual(summarizeUsdBudget(0.25, [{ amount: 0.3 }]), { totalSpent: 0.3, remaining: 0 });
});

test('legacy sub-cent values round per entry and signed historical amounts are retained', () => {
  assert.equal(sumUsd([1.005, 1.005, -0.005, 0.0000001]), 2.01);
  assert.equal(sumUsd([10000000.01, 0.02, -10000000]), 0.03);
});
