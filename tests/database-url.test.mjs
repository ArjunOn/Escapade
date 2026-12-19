import assert from 'node:assert/strict';
import test from 'node:test';
import { prismaDatabaseUrl } from '../src/lib/database-url.ts';

test('adds pgbouncer only to transaction pooler URLs that lack it', () => {
  const pooler = 'postgresql://postgres.ref:p%40ss%23word@pooler.example.com:6543/postgres';
  assert.equal(prismaDatabaseUrl(pooler), pooler + '?pgbouncer=true');
  assert.equal(prismaDatabaseUrl(pooler + '?connection_limit=1'), pooler + '?connection_limit=1&pgbouncer=true');
  for (const unchanged of [pooler + '?pgbouncer=true', pooler.replace('6543', '5432'), 'not a url', '', undefined]) {
    assert.equal(prismaDatabaseUrl(unchanged), unchanged);
  }
});
