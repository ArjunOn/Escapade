import assert from 'node:assert/strict';
import test from 'node:test';
import { readSpendingRequest } from '../src/lib/ai-planner-input.ts';

test('spending requests become a proposed expense', () => {
  const cases = {
    'Add $13 for fuel as spending in my budget': ['1300', 'Fuel', 'Traveling', 0],
    'I spent 20 dollars on lunch yesterday': ['2000', 'Lunch', 'Social', 1],
    'log $8.50 parking': ['850', 'Parking', 'Traveling', 0],
    'add 45$ concert tickets to my expenses': ['4500', 'Concert tickets', 'Events', 0],
    'Paid $30 for a gift': ['3000', 'A gift', 'Other', 0],
    'add $12 to my budget': ['1200', 'Spending', 'Other', 0],
    'add $5,000.50 for rent': ['500050', 'Rent', 'Other', 0],
  };
  for (const [message, [amountMinor, description, category, daysAgo]] of Object.entries(cases)) {
    assert.deepEqual(readSpendingRequest(message), { amountMinor, description, category, daysAgo }, message);
  }
});

test('planning, questions and bad amounts are not spending', () => {
  for (const message of ['Plan my perfect Saturday with $50', 'Find me outdoor activities under $30', 'How much have I spent?',
    'Add the jazz concert to my week', 'add $0 for fuel', 'add $1.234 for fuel', 'add $5,00 for rent', 'add $1,0000 for rent', 'Plan and add $13 for fuel'])
    assert.equal(readSpendingRequest(message), null, message);
});
