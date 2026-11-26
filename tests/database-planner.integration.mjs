import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';
import { createPlannerSlot, parsePlannerSlot } from '../src/lib/planner-slots.ts';

const target = new URL(process.env.DATABASE_URL);
if (target.hostname !== '127.0.0.1' || target.username !== 'escapade_test' || target.pathname !== '/escapade_m0') {
  throw new Error('Planner integration requires the disposable migration fixture');
}
const db = new PrismaClient();
try {
  const raw = { operationId: 'first', title: 'Weekend', timeZone: 'America/New_York',
    startsAt: '2026-12-05T15:00:00.000Z', endsAt: '2026-12-05T16:00:00.000Z' };
  assert.equal(parsePlannerSlot({ ...raw, timeZone: 'Unknown/Zone' }), null);
  assert.equal(parsePlannerSlot({ ...raw, endsAt: raw.startsAt }), null);
  assert.equal(parsePlannerSlot({ ...raw, startsAt: '2026-12-05T15:00:00' }), null);
  const first = parsePlannerSlot(raw);
  assert.ok(first);
  const [one, two] = await Promise.all([
    createPlannerSlot(db, 'test-a', first),
    createPlannerSlot(db, 'test-a', { ...first, operationId: 'competing-slot' }),
  ]);
  assert.deepEqual([one.outcome, two.outcome].sort(), ['overlap', 'saved']);
  const winner = one.outcome === 'saved' ? one.slot : two.slot;
  const retry = await createPlannerSlot(db, 'test-a', { ...first, operationId: winner.operationId });
  assert.equal(retry.created, false);
  assert.equal(retry.slot.id, winner.id);
  const changed = await createPlannerSlot(db, 'test-a', { ...first, operationId: winner.operationId, title: 'Different title' });
  assert.equal(changed.outcome, 'conflict');
  assert.equal((await createPlannerSlot(db, 'test-b', first)).outcome, 'saved');
  assert.equal((await createPlannerSlot(db, 'test-a', {
    ...first, operationId: 'adjacent', startsAt: first.endsAt, endsAt: new Date('2026-12-05T17:00:00Z'),
  })).outcome, 'saved');
  await assert.rejects(db.plannerSlot.create({ data: { ...first, operationId: 'direct', userId: 'test-a' } }));
  assert.equal(await db.plannerSlot.count({ where: { userId: 'test-a' } }), 2);
  console.log('Verified planner exclusion, owner isolation, adjacency and replay.');
} finally {
  await db.$disconnect();
}
