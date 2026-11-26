import assert from 'node:assert/strict';
import test from 'node:test';
import { parsePlannerPreferences } from '../src/lib/planner-preferences.ts';

test('planner preferences trim and deduplicate labels and accept explicit empty preferences', () => {
  assert.deepEqual(parsePlannerPreferences({ interests: [' Jazz ', 'jazz', 'Hiking'], vibes: [' Relaxed '] }),
    { interests: ['Jazz', 'Hiking'], vibes: ['Relaxed'] });
  assert.deepEqual(parsePlannerPreferences({ interests: [], vibes: [] }), { interests: [], vibes: [] });
  assert.equal(parsePlannerPreferences({ interests: ['a\nb'], vibes: [] }), null);
  assert.equal(parsePlannerPreferences({ interests: [], vibes: [4] }), null);
  assert.equal(parsePlannerPreferences({ interests: Array(25).fill('x'), vibes: [] }), null);
});
