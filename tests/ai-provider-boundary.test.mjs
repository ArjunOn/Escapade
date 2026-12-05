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

test('local model selection requires an explicit server flag and stays on the configured loopback', async (t) => {
  const flag = process.env.ESCAPADE_LOCAL_AI_ENABLED;
  const base = process.env.OLLAMA_BASE_URL;
  const fetchMock = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ message: { content: 'Synthetic local response' } }));
  const request = { messages: [{ role: 'user', content: 'Find events' }] };
  try {
    process.env.ESCAPADE_LOCAL_AI_ENABLED = 'false';
    assert.equal((await generateAIResponse(request, 'ollama')).provider, 'mock');
    process.env.ESCAPADE_LOCAL_AI_ENABLED = 'true';
    process.env.OLLAMA_BASE_URL = 'http://example.test:11434';
    assert.equal((await generateAIResponse(request, 'ollama')).provider, 'mock');
    assert.equal(fetchMock.mock.callCount(), 0);
    process.env.OLLAMA_BASE_URL = 'http://127.0.0.1:11435';
    assert.equal((await generateAIResponse(request, 'ollama')).provider, 'ollama');
    const [url, options] = fetchMock.mock.calls[0].arguments;
    assert.equal(String(url), 'http://127.0.0.1:11435/api/chat');
    assert.equal(options.redirect, 'error');
    assert.ok(options.signal instanceof AbortSignal);
    let cancelled = false;
    fetchMock.mock.mockImplementationOnce(async () => new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"padding":"'));
        controller.enqueue(new Uint8Array(128 * 1024).fill(65));
      },
      cancel() { cancelled = true; },
    })));
    assert.equal((await generateAIResponse(request, 'ollama')).provider, 'mock');
    assert.equal(cancelled, true);
  } finally {
    if (flag === undefined) delete process.env.ESCAPADE_LOCAL_AI_ENABLED;
    else process.env.ESCAPADE_LOCAL_AI_ENABLED = flag;
    if (base === undefined) delete process.env.OLLAMA_BASE_URL;
    else process.env.OLLAMA_BASE_URL = base;
  }
});
