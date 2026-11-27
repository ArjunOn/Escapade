import assert from 'node:assert/strict';
import test from 'node:test';
import { parseGoalCreate, parseGoalPatch, parseProfilePatch } from '../src/lib/api-mutation-input.ts';

const goal = { title: ' Read more ', type: 'short_term', targetValue: 2, unit: 'books' };

test('goal creation validates the payload and strips client ownership fields', () => {
  assert.deepEqual(parseGoalCreate({ ...goal, deadline: '2028-02-29', userId: 'ignored' }), {
    ...goal, title: 'Read more', description: null, category: null, deadline: new Date('2028-02-29'),
  });
  for (const input of [null, [], { ...goal, type: 'other' }, { ...goal, title: ' ' },
    { ...goal, targetValue: 0 }, { ...goal, targetValue: Infinity }, { ...goal, targetValue: true },
    { ...goal, targetValue: '2' }, { ...goal, deadline: '2027-02-29' },
    { ...goal, deadline: '2028-02-29T12:00:00' }]) {
    assert.equal(parseGoalCreate(input), null);
  }
});

test('goal changes preserve zero progress and an explicitly cleared deadline', () => {
  assert.deepEqual(parseGoalPatch({ currentValue: 0, deadline: null, status: 'active' }), {
    currentValue: 0, deadline: null, status: 'active',
  });
  for (const input of [{}, { userId: 'ignored' }, { title: null }, { currentValue: -1 },
    { currentValue: null }, { status: 'done' }, { deadline: 'not-a-date' }]) {
    assert.equal(parseGoalPatch(input), null);
  }
});

test('profile changes allow only a bounded nonblank display name', () => {
  assert.deepEqual(parseProfilePatch({ name: '  Alex  ', authUserId: 'ignored', marketplaceReservationAllowed: true }),
    { name: 'Alex' });
  for (const input of [null, {}, { name: ' ' }, { name: 12 }, { name: 'a'.repeat(121) }]) {
    assert.equal(parseProfilePatch(input), null);
  }
});
