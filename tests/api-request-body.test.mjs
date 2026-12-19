import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const apiRoot = fileURLToPath(new URL('../src/app/api/', import.meta.url));

function collectRouteFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? collectRouteFiles(path) : entry.name === 'route.ts' ? [path] : [];
  });
}

test('API route handlers use bounded request-body parsing', () => {
  const unbounded = collectRouteFiles(apiRoot).flatMap(path => {
    const source = readFileSync(path, 'utf8');
    return /\brequest\s*\.\s*(?:json|text|arrayBuffer|formData|blob|bytes|clone)\s*\(/i.test(source)
      ? [path.slice(apiRoot.length + 1)] : [];
  });
  assert.deepEqual(unbounded, []);
});
