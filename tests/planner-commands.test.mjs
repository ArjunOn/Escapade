import assert from 'node:assert/strict';
import test from 'node:test';
import { readPlannerCommand } from '../src/lib/planner-commands.ts';

const saturday = new Date(2026, 11, 19, 12); // a Saturday
const read = message => readPlannerCommand(message, saturday);

test('budget, spending and expense commands', () => {
  for (const message of ['set my budget to 200', 'Set budget to $400', 'change my weekly budget to 1,250.50', 'my budget is 75', 'budget to 0'])
    assert.equal(read(message)?.kind, 'budget', message);
  assert.deepEqual(read('set my budget to 200'), { kind: 'budget', amountMinor: '20000' });
  assert.deepEqual(read('change my weekly budget to 1,250.50'), { kind: 'budget', amountMinor: '125050' });
  assert.deepEqual(read('Add $13 for fuel'), { kind: 'spend', amountMinor: '1300', description: 'Fuel', category: 'Traveling', daysAgo: 0 });
  assert.deepEqual(read('remove the last expense'), { kind: 'unspend', match: null });
  assert.deepEqual(read('delete the fuel expense'), { kind: 'unspend', match: 'fuel' });
});

test('My Week, goals, journal, profile, theme and pages', () => {
  assert.deepEqual(read('Add hiking on Sunday at 10am for 3 hours'),
    { kind: 'activity', title: 'Hiking', daysAhead: 1, startTime: '10:00', durationMinutes: 180, costMinor: '0', category: 'Outdoor' });
  assert.deepEqual(read('schedule dinner with Sam tomorrow at 7:30 pm for $40'),
    { kind: 'activity', title: 'Dinner with Sam', daysAhead: 1, startTime: '19:30', durationMinutes: 120, costMinor: '4000', category: 'Social' });
  assert.equal(read('add yoga next saturday at 9am')?.daysAhead, 7);
  assert.equal(read('add yoga today at 6pm')?.daysAhead, 0);
  assert.deepEqual(read('create a goal to attend 4 concerts'), { kind: 'goal', title: 'Attend 4 concerts', targetValue: 4, unit: 'concerts', longTerm: false });
  assert.deepEqual(read('add a goal to save $500 this year'), { kind: 'goal', title: 'Save $500 this year', targetValue: 500, unit: 'dollars', longTerm: true });
  assert.deepEqual(read('add to my journal: had a great time at the market'), { kind: 'journal', text: 'Had a great time at the market', mood: 'Happy' });
  assert.deepEqual(read('change my name to alex'), { kind: 'name', name: 'Alex' });
  assert.deepEqual(read('I live in Chicago, IL'), { kind: 'city', text: 'Chicago, IL' });
  assert.deepEqual(read('switch to dark mode'), { kind: 'theme', dark: true });
  assert.deepEqual(read('turn off dark mode'), { kind: 'theme', dark: false });
  assert.deepEqual(read('open my budget'), { kind: 'open', path: '/budget', label: 'Budget' });
  assert.deepEqual(read('go to my week'), { kind: 'open', path: '/planner', label: 'My Week' });
  assert.equal(read('what can you do?')?.kind, 'help');
});

test('looking for food and places asks for places, not events', () => {
  for (const [message, query] of [['Find sushi near me', 'sushi'], ['Where can I get brunch in Ann Arbor?', 'brunch in Ann Arbor'], ['What should I eat', 'restaurants'],
    ['show me restaurants open now', 'restaurants open now'], ['any good coffee nearby', 'good coffee'], ['best museums in Chicago', 'best museums in Chicago']])
    assert.deepEqual(read(message), { kind: 'places', query }, message);
  for (const message of ['find food festivals', 'what free museums are there', 'what did I spend on lunch', 'show me food events', 'plan dinner and a show'])
    assert.equal(read(message), null, message);
  assert.equal(read('Add $13 for lunch')?.kind, 'spend');
  assert.equal(read('Add lunch tomorrow at noon')?.kind, 'activity');
});

test('questions and plans stay with the planner', () => {
  for (const message of ['what is my budget?', 'Plan my perfect Saturday with $50', 'What free events are happening this weekend?',
    'Find me outdoor activities under $30', 'how much have I spent?', 'plan a budget weekend', 'Add hiking to my week', 'show me jazz'])
    assert.equal(read(message), null, message);
});
