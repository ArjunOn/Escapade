import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';
import { parseSettlement, settleBudgetCommitment } from '../src/lib/budget-settlement.ts';

import { createBudgetPeriod, getBudgetSummary, parseBudgetPeriod } from '../src/lib/budget-period.ts';

const target = new URL(process.env.DATABASE_URL);
if (target.hostname !== '127.0.0.1' || target.username !== 'escapade_test' || target.pathname !== '/escapade_m0') {
  throw new Error('Settlement integration requires the disposable migration fixture');
}

const db = new PrismaClient();
try {
  const initial = await getBudgetSummary(db, 'test-a', 'budget-a');
  assert.equal(initial.remainingMinor, '1');
  assert.equal(initial.outstandingMinor, '1');
  assert.equal(initial.spentMinor, '9007199254740997');
  assert.equal(await getBudgetSummary(db, 'test-b', 'budget-a'), null);
  const period = parseBudgetPeriod({ currency: 'USD', limitMinor: '9007199254740993',
    startsAt: '2026-12-08T00:00:00.000Z', endsAt: '2026-12-15T00:00:00.000Z' });
  assert.ok(period);
  assert.equal(parseBudgetPeriod({ currency: 'usd', limitMinor: '0' }), null);
  const budgets = await Promise.all([
    createBudgetPeriod(db, 'test-a', period),
    createBudgetPeriod(db, 'test-a', period),
  ]);
  assert.equal(budgets.filter(result => result.created).length, 1);
  assert.equal(budgets[0].budget.id, budgets[1].budget.id);
  const empty = await getBudgetSummary(db, 'test-a', budgets[0].budget.id);
  assert.equal(empty.limitMinor, '9007199254740993');
  assert.equal(empty.remainingMinor, empty.limitMinor);
  assert.equal(empty.outstandingMinor, '0');
  assert.equal(empty.spentMinor, '0');
  assert.deepEqual(await createBudgetPeriod(db, 'test-a', { ...period, limitMinor: BigInt(0) }), { outcome: 'conflict' });
  const raw = { commitmentId: 'commitment-b', amountMinor: '9007199254740993', occurredAt: '2026-12-03T00:00:00.000Z' };
  assert.equal(parseSettlement({ ...raw, amountMinor: 1 }), null);
  assert.equal(parseSettlement({ ...raw, amountMinor: '9223372036854775808' }), null);
  assert.equal(parseSettlement({ ...raw, occurredAt: '2026-02-30T00:00:00.000Z' }), null);
  const input = parseSettlement(raw);
  assert.ok(input);
  assert.deepEqual(await settleBudgetCommitment(db, 'test-b', 'budget-a', input), { outcome: 'missing' });
  assert.deepEqual(await settleBudgetCommitment(db, 'test-a', 'budget-a', {
    ...input, occurredAt: new Date('2026-12-08T00:00:00Z'),
  }), { outcome: 'outside_period' });

  const results = await Promise.all([
    settleBudgetCommitment(db, 'test-a', 'budget-a', input),
    settleBudgetCommitment(db, 'test-a', 'budget-a', input),
  ]);
  assert.equal(results.filter(result => result.created).length, 1);
  assert.equal(results[0].expense.id, results[1].expense.id);
  assert.equal(results[0].expense.amountMinor, raw.amountMinor);
  assert.deepEqual(await settleBudgetCommitment(db, 'test-a', 'budget-a', {
    ...input, amountMinor: BigInt(2),
  }), { outcome: 'conflict' });
  const settled = await getBudgetSummary(db, 'test-a', 'budget-a');
  assert.equal(settled.outstandingMinor, '0');
  assert.equal(settled.remainingMinor, '-9007199254740991');
  console.log('Verified owner-scoped budget creation, exact summaries, settlement and concurrent replay.');
} finally {
  await db.$disconnect();
}
