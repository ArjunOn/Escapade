import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { cancelPlannerSlot, createPlannerSlot, listPlannerSlots, parsePlannerRange, parsePlannerSlot } from '../src/lib/planner-slots.ts';

import { cancelBudgetCommitment, createBudgetCommitment, listBudgetCommitments, parseCommitment } from '../src/lib/budget-commitment.ts';

import { loadItineraryConstraints } from '../src/lib/itinerary-constraints.ts';

import { applyItinerary, issueItineraryDraft, parseItineraryApproval } from '../src/lib/itinerary-approval.ts';

import { readAvailability, replaceAvailability } from '../src/lib/owned-availability.ts';

import { readPlannerPreferences, savePlannerPreferences } from '../src/lib/planner-preferences.ts';

import { createCustomActivity, listCustomActivities, parseCustomActivity } from '../src/lib/custom-activities.ts';

import { completePlannerSlot, readSlotCompletion } from '../src/lib/planner-completion.ts';

import { readCompletionSummary, readGoalsWithProgress } from '../src/lib/synced-progress.ts';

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
  const range = parsePlannerRange(new URLSearchParams({
    from: '2026-12-05T15:00:00.000Z', to: '2026-12-06T00:00:00.000Z',
  }));
  assert.ok(range);
  assert.equal(parsePlannerRange(new URLSearchParams({ from: '2026-12-05', to: '2026-12-06' })), null);
  assert.equal(await cancelPlannerSlot(db, 'test-b', winner.id), 'missing');
  assert.equal(await cancelPlannerSlot(db, 'test-a', winner.id), 'cancelled');
  assert.equal(await cancelPlannerSlot(db, 'test-a', winner.id), 'cancelled');
  assert.equal((await listPlannerSlots(db, 'test-a', range)).slots.length, 1);
  assert.equal(await listPlannerSlots(db, 'test-b', { ...range, after: winner.id }), null);
  assert.equal((await createPlannerSlot(db, 'test-a', { ...first, operationId: winner.operationId })).outcome, 'cancelled');
  assert.equal((await createPlannerSlot(db, 'test-a', { ...first, operationId: 'replacement' })).outcome, 'saved');

  await db.plannerSlot.createMany({ data: Array.from({ length: 50 }, (_, index) => ({
    ...first, operationId: 'page-' + index, id: randomUUID(), userId: 'test-a',
    startsAt: new Date(Date.UTC(2026, 11, 5, 18, index)),
    endsAt: new Date(Date.UTC(2026, 11, 5, 18, index + 1)),
  })) });
  const page = await listPlannerSlots(db, 'test-a', range);
  const tail = await listPlannerSlots(db, 'test-a', { ...range, after: page.nextCursor });
  assert.equal(page.slots.length, 50);
  assert.equal(tail.slots.length, 2);
  assert.equal(tail.nextCursor, null);
  assert.equal(new Set([...page.slots, ...tail.slots].map(slot => slot.id)).size, 52);
  const slot = page.slots[0];
  const link = parseCommitment({ operationId: 'planner-link', amountMinor: '1234', plannerSlotId: slot.id });
  assert.ok(link);
  assert.deepEqual(await createBudgetCommitment(db, 'test-b', 'budget-b', link), { outcome: 'slot_missing' });
  const results = await Promise.all([
    createBudgetCommitment(db, 'test-a', 'budget-a', link),
    createBudgetCommitment(db, 'test-a', 'budget-a', { ...link, operationId: 'planner-link-other' }),
  ]);
  assert.deepEqual(results.map(result => result.outcome).sort(), ['conflict', 'saved']);
  const winnerIndex = results.findIndex(result => result.created);
  const record = results[winnerIndex].commitment;
  const repeat = await createBudgetCommitment(db, 'test-a', 'budget-a', {
    ...link, operationId: winnerIndex === 0 ? 'planner-link' : 'planner-link-other',
  });
  assert.equal(repeat.created, false);
  assert.equal(repeat.commitment.id, record.id);
  assert.equal((await listBudgetCommitments(db, 'test-a', 'budget-a', null)).commitments
    .find(row => row.id === record.id).plannerSlotId, slot.id);
  assert.equal(await cancelBudgetCommitment(db, 'test-a', 'budget-a', record.id), 'cancelled');
  assert.equal((await createBudgetCommitment(db, 'test-a', 'budget-a', {
    ...link, operationId: 'planner-link-replacement',
  })).outcome, 'saved');
  const linked = (await listPlannerSlots(db, 'test-a', range)).slots.find(row => row.id === slot.id);
  assert.deepEqual(linked.budget, { amountMinor: '1234', currency: 'USD', settled: false });
  assert.ok((await listPlannerSlots(db, 'test-b', range)).slots.every(row => row.budget === null));
  const constraints = await loadItineraryConstraints(db, 'test-a', 'budget-a', range.from, range.to);
  assert.equal(typeof constraints.budget.remainingMinor, 'string');
  assert.equal(constraints.occupied.length, 52);
  assert.ok(constraints.occupied.every(item => typeof item.startsAt === 'string'));
  assert.equal(await loadItineraryConstraints(db, 'test-b', 'budget-a', range.from, range.to), null);
  assert.equal(await loadItineraryConstraints(db, 'test-b', 'budget-b', range.from, range.to), null);
  const ownOnly = await loadItineraryConstraints(db, 'test-b', null, range.from, range.to);
  assert.equal(ownOnly.occupied.length, 1);
  assert.equal(ownOnly.budget, null);
  const day = new Date('2026-12-05T00:00:00Z');
  await db.budgetPeriod.create({ data: {
    id: 'approval-budget', userId: 'test-a', currency: 'USD', limitMinor: BigInt(2500),
    startsAt: day, endsAt: new Date('2026-12-06T00:00:00Z'),
  } });
  const events = [12, 13, 15].map((hour, index) => ({
    id: 'approval-event-' + index, title: 'Approval event ' + index, sourceName: 'fixture',
    sourceCheckedAt: day,
    sourceId: String(index), startDateTime: new Date(Date.UTC(2026, 11, 5, hour)),
    endDateTime: new Date(Date.UTC(2026, 11, 5, hour + 1)), costMinor: 1000n, url: 'https://example.test',
  }));
  await db.externalEvent.createMany({ data: events });
  const item = row => ({ eventId: row.id, title: row.title,
    startsAt: row.startDateTime.toISOString(), endsAt: row.endDateTime.toISOString(), amountMinor: '1000' });
  async function request(indexes) {
    const budgetId = 'approval-budget';
    const items = indexes.map(index => item(events[index]));
    const { id: operationId } = await issueItineraryDraft(db, 'test-a', budgetId, items, day);
    return parseItineraryApproval({ budgetId, operationId, items });
  }
  const conflicting = await request([0, 2]);
  assert.deepEqual(await applyItinerary(db, 'test-a', conflicting, day), { outcome: 'conflict' });
  assert.equal(await db.budgetCommitment.count({ where: { periodId: 'approval-budget' } }), 0);
  assert.equal(await db.plannerSlot.count({ where: { operationId: { contains: conflicting.operationId } } }), 0);

  const narrow = { timeZone: 'UTC', windows: [{ dayOfWeek: 6, startHour: 12, endHour: 13 }] };
  await replaceAvailability(db, 'test-a', narrow);
  assert.deepEqual(await readAvailability(db, 'test-a'), narrow);
  assert.equal(await readAvailability(db, 'test-b'), null);
  assert.deepEqual(await applyItinerary(db, 'test-a', await request([0, 1]), day), { outcome: 'stale' });
  const broad = { timeZone: 'UTC', windows: [{ dayOfWeek: 6, startHour: 12, endHour: 16 }] };
  await replaceAvailability(db, 'test-a', broad);
  assert.deepEqual((await loadItineraryConstraints(db, 'test-a', null, range.from, range.to)).availability, broad);
  const expired = await request([2]);
  assert.deepEqual(await applyItinerary(db, 'test-a', expired, new Date(+day + 15 * 60_000)), { outcome: 'draft_unavailable' });
  const approved = await request([0, 1]);
  assert.deepEqual(await applyItinerary(db, 'test-b', approved, day), { outcome: 'missing' });
  const writes = await Promise.all([applyItinerary(db, 'test-a', approved, day), applyItinerary(db, 'test-a', approved, day)]);
  assert.deepEqual(writes.map(row => row.created).sort(), [false, true]);
  assert.equal(await db.budgetCommitment.count({ where: { periodId: 'approval-budget' } }), 2);
  assert.deepEqual(await applyItinerary(db, 'test-a', approved, new Date(+day + 15 * 60_000)), { outcome: 'saved', created: false });
  assert.deepEqual(await applyItinerary(db, 'test-a', await request([2]), day), { outcome: 'stale' });
  const preferences = { interests: ['Jazz'], vibes: ['Relaxed'], travelMode: 'walk' };
  assert.deepEqual(await savePlannerPreferences(db, 'test-a', preferences, 0), { preferences, revision: 1 });
  assert.deepEqual((await loadItineraryConstraints(db, 'test-a', null, range.from, range.to)).preferences, preferences);
  assert.equal(await readPlannerPreferences(db, 'test-b'), null);
  const cleared = { interests: [], vibes: [] };
  assert.deepEqual(await savePlannerPreferences(db, 'test-a', cleared, 1), {
    preferences: { ...cleared, travelMode: 'walk' }, revision: 2,
  });
  assert.deepEqual(await readPlannerPreferences(db, 'test-a'), { ...cleared, travelMode: 'walk' });
  assert.equal(await savePlannerPreferences(db, 'test-a', preferences, 1), null);
  const racedPreferences = await Promise.all([
    savePlannerPreferences(db, 'test-a', preferences, 2),
    savePlannerPreferences(db, 'test-a', { interests: ['Cinema'], vibes: ['Quiet'], travelMode: 'walk' }, 2),
  ]);
  assert.equal(racedPreferences.filter(Boolean).length, 1);
  assert.equal(racedPreferences.filter(row => row === null).length, 1);
  const custom = parseCustomActivity({ operationId: 'private-entry', title: ' Studio session ',
    category: 'Art', description: 'Practice watercolor', costMinor: '9007199254740993' });
  assert.ok(custom);
  assert.equal(parseCustomActivity({ ...custom, costMinor: '-1' }), null);
  const edits = await Promise.all([createCustomActivity(db, 'test-a', custom), createCustomActivity(db, 'test-a', custom)]);
  assert.equal(edits.filter(result => result.created).length, 1);
  assert.equal(edits[0].activity.costMinor, '9007199254740993');
  assert.equal(edits[0].activity.id, edits[1].activity.id);
  assert.deepEqual(await createCustomActivity(db, 'test-a', { ...custom, title: 'Changed' }), { outcome: 'conflict' });
  await db.activity.create({ data: { title: 'Legacy watercolor', category: 'Art', userId: 'test-a' } });
  const filter = { category: 'art', text: 'WATERCOLOR', after: null };
  assert.deepEqual((await listCustomActivities(db, 'test-a', filter)).activities, [edits[0].activity]);
  assert.deepEqual((await listCustomActivities(db, 'test-b', filter)).activities, []);
  const customSlot = parsePlannerSlot({ operationId: 'schedule-custom', title: 'Client title',
    startsAt: '2026-12-05T20:00:00.000Z', endsAt: '2026-12-05T21:00:00.000Z',
    timeZone: 'UTC', customActivityId: edits[0].activity.id });
  assert.deepEqual(await createPlannerSlot(db, 'test-b', customSlot), { outcome: 'activity_missing' });
  const scheduled = await createPlannerSlot(db, 'test-a', customSlot);
  assert.equal(scheduled.outcome, 'saved');
  assert.equal(scheduled.slot.title, 'Studio session');
  assert.equal(scheduled.slot.customActivityId, edits[0].activity.id);
  assert.equal((await createPlannerSlot(db, 'test-a', customSlot)).created, false);
  const completedAt = new Date('2026-12-05T22:00:00Z');
  const slotId = scheduled.slot.id;
  assert.equal(await completePlannerSlot(db, 'test-b', slotId, 'No access', completedAt), null);
  assert.equal(await completePlannerSlot(db, 'test-a', slotId, 'Too soon', day), null);
  assert.equal(await completePlannerSlot(db, 'test-a', winner.id, 'Cancelled', completedAt), null);
  assert.deepEqual(await completePlannerSlot(db, 'test-a', slotId, 'Private note', completedAt),
    { reflection: 'Private note', completedAt });
  assert.equal(await readSlotCompletion(db, 'test-b', slotId), null);
  assert.equal((await readSlotCompletion(db, 'test-a', slotId)).reflection, 'Private note');
  assert.equal(await cancelPlannerSlot(db, 'test-a', slotId), 'completed');
  const completionRange = { ...range, from: new Date('2026-12-05T20:00:00Z') };
  const listed = (await listPlannerSlots(db, 'test-a', completionRange)).slots.find(row => row.id === slotId);
  assert.ok(listed);
  assert.equal('reflection' in listed, false);
  assert.deepEqual(await completePlannerSlot(db, 'test-a', slotId, null, new Date('2026-12-05T23:00:00Z')),
    { reflection: null, completedAt });
  const ownerSummary = await readCompletionSummary(db, 'test-a', day, new Date('2026-12-06T00:00:00Z'));
  assert.equal(ownerSummary.completed, 1);
  assert.ok(ownerSummary.scheduled > 1);
  assert.deepEqual(await readCompletionSummary(db, 'test-b', day, new Date('2026-12-06T00:00:00Z')),
    { scheduled: 1, completed: 0 });
  const goalBase = { title: 'Synced check-in', unit: 'check-ins', type: 'short_term', targetValue: 1,
    currentValue: 0, createdAt: day, userId: 'test-a', syncedCompletion: true };
  const qualifying = await db.goal.create({ data: goalBase });
  const tooEarly = await db.goal.create({ data: { ...goalBase, deadline: new Date('2026-12-05T21:00:00Z') } });
  const tracked = await readGoalsWithProgress(db, 'test-a');
  assert.equal(tracked.find(row => row.id === qualifying.id).status, 'completed');
  assert.equal(tracked.find(row => row.id === qualifying.id).currentValue, 1);
  assert.equal(tracked.find(row => row.id === tooEarly.id).currentValue, 0);
  assert.ok(!(await readGoalsWithProgress(db, 'test-b')).some(row => row.id === qualifying.id));
  console.log('Verified planner exclusion, owner isolation, adjacency, replay, cancellation and chronological pagination.');
} finally {
  await db.$disconnect();
}
