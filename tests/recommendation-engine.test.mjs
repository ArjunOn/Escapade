import assert from 'node:assert/strict';
import test from 'node:test';
import { scoreEvents } from '../src/lib/recommendation-engine.ts';

const start = new Date(2026, 10, 28, 10);
const end = new Date(2026, 10, 28, 11);
const context = {
  userPreferences: ['jazz'],
  userVibes: [],
  weeklyBudgetRemainingMinor: '1000',
  availabilityWindows: [{ dayOfWeek: start.getDay(), startHour: 10, endHour: 11 }],
};

function event(id, overrides = {}) {
  return { id, title: 'Reading', tags: [], category: null, startDateTime: start, endDateTime: end,
    cost: '10.00', costMinor: '1000', costMax: null, costMaxMinor: null,
    currency: 'USD', isFree: false, isVirtual: true, ...overrides };
}

test('budget, currency and available time exclude candidates before ranking', () => {
  const candidates = [
    event('high-cost', { title: 'Jazz', cost: '11.00', costMinor: '1100' }),
    event('range-over-budget', { cost: '8.00', costMinor: '800', costMax: '12.00', costMaxMinor: '1200' }),
    event('foreign-currency', { currency: 'EUR' }),
    event('too-long', { endDateTime: new Date(2026, 10, 28, 11, 1) }),
    event('starts-at-close', { startDateTime: end, endDateTime: null }),
    event('invalid-date', { startDateTime: new Date(NaN) }),
    event('fits'),
  ];
  const ranked = scoreEvents(candidates, context);
  assert.deepEqual(ranked.map(({ id }) => id), ['fits']);
  assert.deepEqual(ranked[0].matchedTags, []);
});

test('zero budget allows only free events and ties use stable IDs', () => {
  const paid = event('paid', { cost: '0.01', costMinor: '1' });
  const freeB = event('b', { cost: '0.00', costMinor: '0', isFree: true });
  const freeA = event('a', { cost: '0.00', costMinor: '0', isFree: true });
  const options = { ...context, weeklyBudgetRemainingMinor: '0', availabilityWindows: [] };
  for (const list of [[freeB, paid, freeA], [freeA, paid, freeB]]) {
    assert.deepEqual(scoreEvents(list, options).map(({ id }) => id), ['a', 'b']);
  }
});

test('budget eligibility uses exact listed minor units and rejects invalid or sub-cent prices', () => {
  const options = { ...context, weeklyBudgetRemainingMinor: '1000', availabilityWindows: [] };
  const ranked = scoreEvents([
    event('exactly-at-limit', { cost: '10.00', costMinor: '1000' }),
    event('one-cent-over', { cost: '10.01', costMinor: '1001' }),
    event('range-one-cent-over', { cost: '1.00', costMinor: '100', costMax: '10.01', costMaxMinor: '1001' }),
    event('missing-price', { cost: '', costMinor: null }),
    event('malformed-max', { cost: '1.00', costMinor: '100', costMax: '1.001', costMaxMinor: null }),
  ], options);
  assert.deepEqual(ranked.map(({ id }) => id), ['exactly-at-limit']);
});

test('malformed budget minor units fail closed to free listings only', () => {
  const ranked = scoreEvents([
    event('paid', { costMinor: '1' }),
    event('free', { cost: '0.00', costMinor: '0', isFree: true }),
  ], { ...context, weeklyBudgetRemainingMinor: '1.00', availabilityWindows: [] });
  assert.deepEqual(ranked.map(({ id }) => id), ['free']);
});
