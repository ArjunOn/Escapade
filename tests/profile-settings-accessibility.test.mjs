import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repositoryRoot = fileURLToPath(new URL('../', import.meta.url));
const settings = readFileSync(join(repositoryRoot, 'src/components/features/profile/ProfileModal.tsx'), 'utf8');

test('profile and settings form controls have programmatic labels', () => {
  for (const [id, element] of [
    ['profile-display-name', 'input'], ['profile-location', 'LocationSearch'],
    ['availability-day', 'select'], ['availability-start', 'select'],
    ['availability-end', 'select'], ['weekly-spending-goal', 'input'],
  ]) {
    assert.match(settings, new RegExp(`<label htmlFor="${id}"`));
    assert.match(settings, new RegExp(`<${element} id="${id}"`));
  }
  assert.match(settings, /aria-label="Availability label, optional"/);
  assert.match(settings, /aria-label=\{`Remove availability on/);
});

test('profile tabs and interest toggles expose their selected state', () => {
  assert.match(settings, /aria-pressed=\{tab === t\.id\}/);
  assert.match(settings, /aria-pressed=\{interests\.includes\(tag\)\}/);
});

test('discovery filters and manual planner fields expose accessible names and state', () => {
  const discover = readFileSync(join(repositoryRoot, 'src/app/discover/page.tsx'), 'utf8');
  const planner = readFileSync(join(repositoryRoot, 'src/app/planner/page.tsx'), 'utf8');
  assert.match(discover, /aria-label="Search events, venues, and categories"/);
  assert.match(discover, /aria-label="Sort event listings"/);
  assert.match(discover, /aria-expanded=\{showFilters\}/);
  assert.match(discover, /aria-pressed=\{category === cat\}/);
  for (const [id, element] of [
    ['manual-activity-name', 'input'], ['manual-activity-date', 'input'],
    ['manual-activity-start', 'input'], ['manual-activity-cost', 'input'],
    ['manual-activity-category', 'select'],
  ]) {
    assert.match(planner, new RegExp(`<label htmlFor="${id}"`));
    assert.match(planner, new RegExp(`<${element} id="${id}"`));
  }
  assert.match(planner, /aria-label="Activity location, optional"/);
});

test('goal and journal forms expose labels and selected states', () => {
  const goals = readFileSync(join(repositoryRoot, 'src/app/goals/page.tsx'), 'utf8');
  const journal = readFileSync(join(repositoryRoot, 'src/app/journal/page.tsx'), 'utf8');
  for (const id of ['new-goal-title', 'new-goal-target', 'new-goal-unit', 'new-goal-deadline', 'new-goal-note']) {
    assert.match(goals, new RegExp(`<label htmlFor="${id}"`));
    assert.match(goals, new RegExp(`id="${id}"`));
  }
  assert.match(goals, /aria-label="Goal timeframe"/);
  assert.match(goals, /aria-label="Goal category"/);
  assert.match(goals, /aria-pressed=\{type === t\}/);
  assert.match(goals, /aria-pressed=\{category === cat\.value\}/);
  assert.match(journal, /htmlFor="journal-entry-text"/);
  assert.match(journal, /id="journal-entry-text"/);
  assert.match(journal, /htmlFor="journal-entry-tag"/);
  assert.match(journal, /aria-label="Journal mood"/);
  assert.match(journal, /aria-pressed=\{mood === m\.value\}/);
  assert.match(journal, /aria-label=\{`Remove journal tag/);
});
