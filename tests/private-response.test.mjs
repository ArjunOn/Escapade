import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { privateCacheHeaders } from '../src/lib/private-response-policy.ts';

const repositoryRoot = fileURLToPath(new URL('../', import.meta.url));
const privateRoutes = [
  'src/app/api/ai/plan-weekend/route.ts',
  'src/app/api/user/profile/route.ts',
  'src/app/api/v1/activities/route.ts',
  'src/app/api/v1/budgets/route.ts',
  'src/app/api/v1/budgets/[id]/commitments/route.ts',
  'src/app/api/v1/budgets/[id]/commitments/[commitmentId]/route.ts',
  'src/app/api/v1/planner/itineraries/route.ts',
  'src/app/api/v1/planner/progress/route.ts',
];

test('private response headers override cache directives and preserve other headers', () => {
  const headers = privateCacheHeaders({ 'Cache-Control': 'public, max-age=600', 'X-Fixture': 'preserved' });

  assert.equal(headers.get('cache-control'), 'private, no-store');
  assert.equal(headers.get('x-fixture'), 'preserved');
});

test('sensitive API route modules use the private response policy', () => {
  for (const route of privateRoutes) {
    const source = readFileSync(join(repositoryRoot, route), 'utf8');
    assert.match(source, /privateJson/, `${route} must use privateJson for JSON responses`);
    assert.doesNotMatch(source, /NextResponse\.json\s*\(/, `${route} must not bypass privateJson`);
  }

  const commitmentDelete = readFileSync(join(repositoryRoot, privateRoutes[5]), 'utf8');
  assert.match(commitmentDelete, /privateResponse\(new NextResponse\(null,\s*\{ status: 204 \}\)\)/);
});
