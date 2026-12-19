import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { formatUsdAmount, parseBrowserUsd, sumUsd, summarizeUsdBudget, summarizePlannerBudget, usdAmountInput } from '../src/lib/usd-budget.ts';

const repositoryRoot = fileURLToPath(new URL('../', import.meta.url));

test('USD ledger display preserves cents and renders sub-dollar values exactly', () => {
  assert.equal(formatUsdAmount(0.3), '$0.30');
  assert.equal(formatUsdAmount(0.01), '$0.01');
  assert.equal(formatUsdAmount(12), '$12.00');
  assert.equal(formatUsdAmount(1.005), '$1.01');
  assert.equal(formatUsdAmount(-0.5), '-$0.50');
  assert.equal(usdAmountInput(1.005), '1.01');
});

test('profile and budget entry paths reject float parsing for user-entered USD', () => {
  for (const path of [
    'src/components/features/profile/ProfileModal.tsx',
    'src/app/budget/page.tsx',
    'src/components/features/budget/BudgetTracker.tsx',
    'src/app/planner/page.tsx',
  ]) {
    const source = readFileSync(join(repositoryRoot, path), 'utf8');
    assert.match(source, /parseBrowserUsd\(/, path);
    assert.doesNotMatch(source, /parseFloat\(/, path);
  }
  const planner = readFileSync(join(repositoryRoot, 'src/app/planner/page.tsx'), 'utf8');
  assert.match(planner, /parseBrowserUsd\(form\.cost\)/);
  assert.doesNotMatch(planner, /cost: Number\(e\.target\.value\)/);
});

test('discovery budget filters preserve exact USD minor units', () => {
  const source = readFileSync(join(repositoryRoot, 'src/app/discover/page.tsx'), 'utf8');
  assert.match(source, /usdInputToMinor\(maxCost\)/);
  assert.match(source, /p\.set\("maxCostMinor", maximumMinor\)/);
  assert.doesNotMatch(source, /setMaxCost\([^)]*Number\(/);
});

test('expense sums and remaining budget are calculated before converting back to dollars', () => {
  assert.equal(sumUsd([0.1, 0.2]), 0.3);
  assert.deepEqual(summarizeUsdBudget(0.8, [{ amount: 0.1 }, { amount: 0.2 }]), {
    totalSpentMinor: '30', limitMinor: '80', budgetLimitMinor: '80', remainingMinor: '50',
    totalSpent: 0.3, remaining: 0.5,
  });
  assert.deepEqual(summarizeUsdBudget(0.25, [{ amount: 0.3 }]), {
    totalSpentMinor: '30', limitMinor: '25', budgetLimitMinor: '25', remainingMinor: '0',
    totalSpent: 0.3, remaining: 0,
  });
});

test('legacy sub-cent values round per entry and signed historical amounts are retained', () => {
  assert.equal(sumUsd([1.005, 1.005, -0.005, 0.0000001]), 2.01);
  assert.equal(sumUsd([10000000.01, 0.02, -10000000]), 0.03);
});

test('planner balance counts recorded expenses and outstanding commitments once', () => {
  const expenses = [{ id: 'paid', amount: 0.1 }];
  const activities = [{ cost: 0.1, expenseId: 'paid' }, { cost: 0.2 }];
  assert.deepEqual(summarizePlannerBudget(0.3, expenses, activities), {
    outstanding: 0.2, remaining: 0, overBudget: false,
  });
  assert.deepEqual(summarizePlannerBudget(0.29, expenses, activities), {
    outstanding: 0.2, remaining: 0, overBudget: true,
  });
  assert.equal(summarizePlannerBudget(0.8, [], activities).outstanding, 0.3);
});

test('planner spending is scoped to the displayed week and paid activities remain settled', () => {
  const result = summarizePlannerBudget(100, [
    { id: 'prior-payment', amount: 80, date: '2026-11-29T23:59:00' },
    { id: 'first-day', amount: 15, date: '2026-11-30T00:00:00' },
    { id: 'last-day', amount: 10, date: '2026-12-06T23:59:00' },
    { id: 'next-week', amount: 99, date: '2026-12-07T00:00:00' },
  ], [{ cost: 80, expenseId: 'prior-payment' }, { cost: 5 }], {
    from: new Date(2026, 10, 30), to: new Date(2026, 11, 7),
  });
  assert.deepEqual(result, { outstanding: 5, remaining: 70, overBudget: false });
});

test('new browser USD entries require exact nonnegative dollars and cents', () => {
  assert.equal(parseBrowserUsd('12.34'), 12.34);
  assert.equal(parseBrowserUsd(' 0 '), 0);
  assert.equal(parseBrowserUsd('.5'), 0.5);
  assert.equal(parseBrowserUsd('12.'), 12);
  for (const invalid of ['', '-1', '1e2', '1.005', '90071992547409.90', '90071992547409.93']) {
    assert.equal(parseBrowserUsd(invalid), null);
  }
});
