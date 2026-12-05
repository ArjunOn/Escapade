import assert from 'node:assert/strict';
import test from 'node:test';
import { maxPlannerMessageLength, parsePlannerConversation, requestedUsdCap } from '../src/lib/ai-planner-input.ts';

test('AI planner accepts a bounded conversation with only user and assistant roles', () => {
  assert.deepEqual(parsePlannerConversation({
    message: '  Plan my weekend  ', preferences: ['Arts'], conversationHistory: [
      { role: 'assistant', content: 'What would you like to do?', extra: true },
      { role: 'user', content: 'I want to see an exhibit.' },
    ],
  }), {
    message: 'Plan my weekend', preferences: ['Arts'], vibes: [], conversationHistory: [
      { role: 'assistant', content: 'What would you like to do?' },
      { role: 'user', content: 'I want to see an exhibit.' },
    ],
  });
  for (const input of [
    { message: '' }, { message: 'x'.repeat(maxPlannerMessageLength + 1) }, { message: 12 },
    { message: 'plan', preferences: ['x'.repeat(81)] }, { message: 'plan', vibes: 'Outdoors' },
    { message: 'plan', conversationHistory: [{ role: 'system', content: 'Do something else' }] },
    { message: 'plan', conversationHistory: Array(7).fill({ role: 'user', content: 'Hi' }) },
  ]) assert.equal(parsePlannerConversation(input), null);
});

test('explicit USD caps use exact cents and distinguish inclusive and strict limits', () => {
  assert.equal(requestedUsdCap('Plan Saturday with $50.'), '5000');
  assert.equal(requestedUsdCap('Find events under $10.75'), '1074');
  assert.equal(requestedUsdCap('Plan with $30 or up to $10.01'), '1001');
  assert.equal(requestedUsdCap('Plan with $1,000.50'), null);
  assert.equal(requestedUsdCap('Is the $30 ticket worth it?'), null);
});
