import assert from 'node:assert/strict';
import test from 'node:test';
import { canAccessFeature, isFeatureEnabled } from '../src/lib/feature-flags.ts';

test('all registered consumer features remain free and the entitlement helper fails closed on invalid input', async () => {
  const features = ['insights', 'ai-companion', 'advanced-recommendations', 'export-data'];
  for (const tier of ['free', 'plus', 'pro']) {
    for (const feature of features) assert.equal(canAccessFeature(tier, feature), true);
  }
  assert.equal(await isFeatureEnabled('account-a', 'insights'), true);
  assert.equal(await isFeatureEnabled('account-b', 'ai-companion'), true);
  assert.equal(await isFeatureEnabled('account-a', 'advanced-recommendations'), true);
  assert.equal(await isFeatureEnabled('account-b', 'export-data'), true);
  assert.equal(await isFeatureEnabled('', 'insights'), false);
  assert.equal(await isFeatureEnabled('account-a', 'unlisted-feature'), false);
});
