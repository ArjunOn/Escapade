import assert from 'node:assert/strict';
import test from 'node:test';
import { generateAIResponse } from '../src/services/ai-provider.ts';

test('planning without an authorized provider selection stays in the mock', async (t) => {
  const previousProvider = process.env.AI_PROVIDER;
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('Unexpected outbound request');
  });
  process.env.AI_PROVIDER = 'openai';

  try {
    const result = await generateAIResponse({
      messages: [{ role: 'user', content: 'Plan my weekend' }],
    });
    assert.equal(result.provider, 'mock');
    assert.equal(fetchMock.mock.callCount(), 0);
  } finally {
    if (previousProvider === undefined) delete process.env.AI_PROVIDER;
    else process.env.AI_PROVIDER = previousProvider;
  }
});
