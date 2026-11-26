import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';
import { parseSettlement, settleBudgetCommitment } from '../src/lib/budget-settlement.ts';

const target = new URL(process.env.DATABASE_URL);
if (target.hostname !== '127.0.0.1' || target.username !== 'escapade_test' || target.pathname !== '/escapade_m0') {
  throw new Error('Settlement integration requires the disposable migration fixture');
}

const db = new PrismaClient();
try {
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
  console.log('Verified owner-scoped settlement, concurrent replay, exact amounts and conflicting retries.');
} finally {
  await db.$disconnect();
}
