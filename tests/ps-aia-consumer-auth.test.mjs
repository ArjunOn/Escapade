import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import test from 'node:test';
import { authenticateAvailabilityConsumer } from '../src/lib/ps-aia-consumer-auth.ts';

test('consumer credentials require explicit activation, allowlisting and a unique matching digest', () => {
  const token = randomBytes(32).toString('base64url');
  const digest = createHash('sha256').update(token).digest('hex');
  const headers = new Headers({ 'X-Escapade-Consumer': 'alpha', Authorization: 'Bearer ' + token });
  const env = { ESCAPADE_AVAILABILITY_TRANSPORT_ENABLED: 'true', ESCAPADE_AVAILABILITY_CONSUMERS: 'alpha,beta',
    ESCAPADE_AVAILABILITY_CONSUMER_HASHES: JSON.stringify({ alpha: digest }) };
  assert.equal(authenticateAvailabilityConsumer(headers, env), 'alpha');
  assert.equal(authenticateAvailabilityConsumer(headers, { ...env, ESCAPADE_AVAILABILITY_TRANSPORT_ENABLED: undefined }), null);
  assert.equal(authenticateAvailabilityConsumer(headers, { ...env, ESCAPADE_AVAILABILITY_CONSUMERS: 'beta' }), null);
  for (const config of ['{', '[]', JSON.stringify({ alpha: 'bad' }), JSON.stringify({ alpha: digest, beta: digest })]) {
    assert.equal(authenticateAvailabilityConsumer(headers, { ...env, ESCAPADE_AVAILABILITY_CONSUMER_HASHES: config }), null);
  }
  headers.set('X-Escapade-Consumer', 'beta');
  assert.equal(authenticateAvailabilityConsumer(headers, env), null);
});
