import assert from 'node:assert/strict';
import test from 'node:test';
import { scoreEvents } from '../src/lib/recommendation-engine.ts';

const start = new Date(2026, 10, 28, 10);
const end = new Date(2026, 10, 28, 11);
const context = {
  userPreferences: ['jazz'],
  userVibes: [],
  weeklyBudgetRemaining: 10,
  availabilityWindows: [{ dayOfWeek: start.getDay(), startHour: 10, endHour: 11 }],
};

function event(id, overrides = {}) {
  return { id, title: 'Reading', tags: [], category: null, startDateTime: start, endDateTime: end,
    cost: 10, currency: 'USD', isFree: false, isVirtual: true, ...overrides };
}

test('budget, currency and available time exclude candidates before ranking', () => {
  const candidates = [
    event('high-cost', { title: 'Jazz', cost: 11 }),
    event('range-over-budget', { cost: 8, costMax: 12 }),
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
  const paid = event('paid', { cost: 0.01 });
  const freeB = event('b', { cost: 0, isFree: true });
  const freeA = event('a', { cost: 0, isFree: true });
  const options = { ...context, weeklyBudgetRemaining: 0, availabilityWindows: [] };
  for (const list of [[freeB, paid, freeA], [freeA, paid, freeB]]) {
    assert.deepEqual(scoreEvents(list, options).map(({ id }) => id), ['a', 'b']);
  }
});
