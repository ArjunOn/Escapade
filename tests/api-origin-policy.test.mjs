import assert from 'node:assert/strict';
import test from 'node:test';
import { allowsApiRequestOrigin } from '../src/lib/api-origin-policy.ts';

test('API origin policy admits same-origin browser writes and metadata-free clients', () => {
  const origin = 'https://escapade.example.test';
  const allows = (method, headers) => allowsApiRequestOrigin({ method, headers: new Headers(headers) }, origin);
  assert.equal(allows('POST', { Origin: origin, 'Sec-Fetch-Site': 'same-origin' }), true);
  assert.equal(allows('PATCH', { Origin: origin }), true);
  assert.equal(allows('DELETE', {}), true);
  assert.equal(allows('POST', { Origin: 'https://other.example.test' }), false);
  assert.equal(allows('POST', { Origin: 'null' }), false);
  assert.equal(allows('POST', { Origin: origin, 'Sec-Fetch-Site': 'same-site' }), false);
  assert.equal(allows('POST', { 'Sec-Fetch-Site': 'cross-site' }), false);
  assert.equal(allows('POST', { 'Sec-Fetch-Site': 'same-origin' }), false);
  assert.equal(allows('GET', { 'Sec-Fetch-Site': 'cross-site' }), true);
  assert.equal(allows('OPTIONS', { 'Sec-Fetch-Site': 'cross-site' }), true);
});
