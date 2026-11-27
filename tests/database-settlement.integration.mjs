import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';
import { parseSettlement, settleBudgetCommitment } from '../src/lib/budget-settlement.ts';

import { createBudgetPeriod, getBudgetSpendingPace, getBudgetSummary, listBudgetPeriods, parseBudgetPeriod } from '../src/lib/budget-period.ts';

import { cancelBudgetCommitment, createBudgetCommitment, listBudgetCommitments, parseCommitment } from '../src/lib/budget-commitment.ts';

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
  const asOf = new Date('2026-12-04T00:00:00.000Z');
  const future = await db.budgetExpense.create({ data: {
    periodId: 'budget-a', amountMinor: 765n, occurredAt: new Date('2026-12-06T00:00:00.000Z'),
  } });
  try {
    assert.deepEqual(await getBudgetSpendingPace(db, 'test-a', 'budget-a', asOf),
      { projectedMinor: ((9007199254740997n * 7n + 2n) / 3n).toString() });
    assert.equal(await getBudgetSpendingPace(db, 'test-b', 'budget-a', asOf), null);
    assert.equal(await getBudgetSpendingPace(db, 'test-a', 'budget-a', new Date('2026-12-01T23:59:00Z')), null);
    assert.equal(await getBudgetSpendingPace(db, 'test-a', 'budget-a', new Date('2026-12-08T00:00:00Z')), null);
  } finally {
    await db.budgetExpense.delete({ where: { id: future.id } });
  }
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
  const operation = parseCommitment({ operationId: 'scheduled-activity', amountMinor: '9007199254740993' });
  assert.ok(operation);
  assert.equal(parseCommitment({ operationId: 'bad key', amountMinor: '1' }), null);
  assert.equal(parseCommitment({ operationId: 'valid', amountMinor: '-1' }), null);
  assert.deepEqual(await createBudgetCommitment(db, 'test-b', 'budget-a', operation), { outcome: 'missing' });
  const reservations = await Promise.all([
    createBudgetCommitment(db, 'test-a', budgets[0].budget.id, operation),
    createBudgetCommitment(db, 'test-a', budgets[0].budget.id, operation),
  ]);
  assert.equal(reservations.filter(result => result.created).length, 1);
  assert.deepEqual(reservations[0].commitment, reservations[1].commitment);
  assert.equal(reservations[0].commitment.amountMinor, '9007199254740993');
  assert.deepEqual(await createBudgetCommitment(db, 'test-a', budgets[0].budget.id, {
    ...operation, amountMinor: BigInt(1),
  }), { outcome: 'conflict' });
  assert.equal((await getBudgetSummary(db, 'test-a', budgets[0].budget.id)).remainingMinor, '0');

  await db.budgetPeriod.createMany({ data: Array.from({ length: 24 }, (_, index) => ({
    id: 'page-' + String(index).padStart(2, '0'), userId: 'test-a', currency: 'USD', limitMinor: BigInt(0),
    startsAt: new Date(Date.UTC(2027, 0, index + 1)), endsAt: new Date(Date.UTC(2027, 0, index + 2)),
  })) });
  const firstPage = await listBudgetPeriods(db, 'test-a', null);
  const lastPage = await listBudgetPeriods(db, 'test-a', firstPage.nextCursor);
  assert.equal(firstPage.budgets.length, 25);
  assert.equal(lastPage.budgets.length, 1);
  assert.equal(lastPage.nextCursor, null);
  const ids = [...firstPage.budgets, ...lastPage.budgets].map(row => row.id);
  assert.equal(new Set(ids).size, 26);
  assert.ok(!ids.includes('budget-b'));
  assert.equal((await listBudgetPeriods(db, 'test-b', null)).budgets[0].id, 'budget-b');
  const owner = 'test-a';
  const periodId = budgets[0].budget.id;
  const commitmentId = reservations[0].commitment.id;
  assert.equal(await listBudgetCommitments(db, 'test-b', periodId, null), null);
  assert.equal(await cancelBudgetCommitment(db, 'test-b', periodId, commitmentId), 'missing');
  assert.equal(await cancelBudgetCommitment(db, owner, 'budget-a', 'commitment-a'), 'settled');
  assert.equal(await cancelBudgetCommitment(db, owner, periodId, commitmentId), 'cancelled');
  assert.equal(await cancelBudgetCommitment(db, owner, periodId, commitmentId), 'cancelled');
  assert.deepEqual(await createBudgetCommitment(db, owner, periodId, operation), { outcome: 'conflict' });
  assert.equal((await getBudgetSummary(db, owner, periodId)).outstandingMinor, '0');
  assert.deepEqual(await settleBudgetCommitment(db, owner, periodId, {
    ...input, commitmentId, occurredAt: period.startsAt,
  }), { outcome: 'cancelled' });

  const race = await createBudgetCommitment(db, owner, periodId, { ...operation, operationId: 'race' });
  const racingId = race.commitment.id;
  const [cancelled, payment] = await Promise.all([
    cancelBudgetCommitment(db, owner, periodId, racingId),
    settleBudgetCommitment(db, owner, periodId, { ...input, commitmentId: racingId, occurredAt: period.startsAt }),
  ]);
  assert.ok((cancelled === 'cancelled' && payment.outcome === 'cancelled') ||
    (cancelled === 'settled' && payment.outcome === 'settled'));
  const rows = (await listBudgetCommitments(db, owner, periodId, null)).commitments;
  assert.equal(rows.find(row => row.id === commitmentId).status, 'cancelled');
  assert.equal(rows.find(row => row.id === racingId).status, cancelled);
  console.log('Verified owner-scoped budget creation, exact summaries, settlement, concurrent replay, pagination and cancellation races.');
} finally {
  await db.$disconnect();
}
