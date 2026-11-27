import assert from 'node:assert/strict';
import test from 'node:test';
import { configuredAvailabilityConsumers, plannerAvailabilityScope, readPsAiaPlannerAvailability } from '../src/lib/ps-aia-availability.ts';

const from = new Date('2031-02-01T10:00:00Z');
const to = new Date('2031-02-01T12:00:00Z');
const now = new Date('2031-02-01T09:00:00Z');
const grant = { applicationUserId: 'fixture-user', consumerId: 'fixture-consumer',
  scope: plannerAvailabilityScope, from, to, expiresAt: from, revokedAt: null };
const authorization = { applicationUserId: grant.applicationUserId, consumerId: grant.consumerId, grant };

test('availability consumer selection defaults off and fails closed on malformed configuration', () => {
  assert.deepEqual(configuredAvailabilityConsumers(undefined), []);
  assert.deepEqual(configuredAvailabilityConsumers('alpha, https://not-a-consumer.example.test'), []);
  assert.deepEqual(configuredAvailabilityConsumers('alpha, beta, alpha'), ['alpha', 'beta']);
});

test('PS AIA denies absent, mismatched, expired, revoked and out-of-range grants before querying', async () => {
  const db = { plannerSlot: { findMany() { assert.fail('Unauthorized reads must never query slots'); } } };
  for (const supplied of [
    null, { ...grant, applicationUserId: 'another-owner' }, { ...grant, consumerId: 'another-consumer' },
    { ...grant, scope: 'planner.write' }, { ...grant, expiresAt: now }, { ...grant, revokedAt: now },
  ]) {
    assert.equal(await readPsAiaPlannerAvailability(db, { ...authorization, grant: supplied }, { from, to }, now), null);
  }
  assert.equal(await readPsAiaPlannerAvailability(db, authorization, { from: now, to }, now), null);
  assert.equal(await readPsAiaPlannerAvailability(db, authorization, { from, to: from }, now), null);
  const later = new Date(+to + 7 * 86_400_000);
  assert.equal(await readPsAiaPlannerAvailability(db, { ...authorization, grant: { ...grant, to: later } },
    { from, to: later }, now), null);
});

test('PS AIA returns only clipped, coalesced busy intervals for the authorized account', async () => {
  const db = { plannerSlot: { findMany(query) {
    assert.deepEqual(query.where, {
      userId: grant.applicationUserId, cancelledAt: null, startsAt: { lt: to }, endsAt: { gt: from },
    });
    assert.deepEqual(query.select, { startsAt: true, endsAt: true });
    const middle = new Date('2031-02-01T11:00:00Z');
    return [{ startsAt: now, endsAt: middle }, { startsAt: middle, endsAt: new Date(+to + 1000) }];
  } } };
  assert.deepEqual(await readPsAiaPlannerAvailability(db, authorization, { from, to }, now), {
    version: 1, busy: [{ startsAt: from.toISOString(), endsAt: to.toISOString() }],
  });
});
