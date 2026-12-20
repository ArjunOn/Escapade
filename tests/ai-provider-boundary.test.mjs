import assert from 'node:assert/strict';
import test from 'node:test';
import { generateAIResponse, parseMockUsdCents } from '../src/services/ai-provider.ts';

test('mock USD parsing uses exact cents and rejects ambiguous or non-USD prices', () => {
  assert.equal(parseMockUsdCents('$0.1'), 10n);
  assert.equal(parseMockUsdCents('$0.20'), 20n);
  assert.equal(parseMockUsdCents('$9'), 900n);
  assert.equal(parseMockUsdCents('$-1.25'), -125n);
  for (const amount of ['$01.00', '$1.001', 'EUR 1.00', '$1,000.00', 'unknown']) {
    assert.equal(parseMockUsdCents(amount), null);
  }
});

test('mock budget suggestions compare exact USD cents and separate foreign currency listings', async () => {
  const result = await generateAIResponse({ messages: [
    { role: 'system', content: `Weekly budget: $10.00 | Spent: $0.01 | Remaining: $9.99\n\nCatalog listings (3):\n- **Below** | $9.99 | Venue | Sat\n- **At cap** | $10.00 | Venue | Sat\n- **Euro listing** | EUR 5.00 | Venue | Sat\n\nDetected query intent: budget_check` },
    { role: 'user', content: 'Can I afford these?' },
  ] }, 'mock');
  assert.match(result.content, /^You have \*\*\$9\.99 left\*\* this week: \$0\.01 spent of your \$10\.00 budget\./);
  assert.match(result.content, /\*\*Below\*\* — \$9\.99/);
  assert.doesNotMatch(result.content, /At cap|Euro listing/);
});

test('a budget question gets a short answer without listings', async () => {
  const ask = async (budget, message = 'What is my budget?') => (await generateAIResponse({ messages: [
    { role: 'system', content: `${budget}\n\nCatalog listings (1):\n- **Hockey** | Price unavailable | Arena | Sat\n\nDetected query intent: budget_check` },
    { role: 'user', content: message },
  ] }, 'mock')).content;
  assert.equal(await ask('Weekly budget: $50.00 | Spent: $13.00 | Remaining: $37.00'), 'You have **$37.00 left** this week: $13.00 spent of your $50.00 budget.');
  assert.equal(await ask('Weekly budget: $0.00 | Spent: $13.00 | Remaining: $0.00'),
    "You haven't set a weekly budget yet. You've spent **$13.00** this week. Set a budget on the Budget page and I'll keep track of what's left.");
  assert.equal(await ask('Weekly budget: $10.00 | Spent: $13.00 | Remaining: $0.00'), 'You’re **$3.00 over** your $10.00 budget this week ($13.00 spent).'.replace('’', "'"));
  assert.match(await ask('Weekly budget: $50.00 | Spent: $0.00 | Remaining: $50.00', 'What can I afford?'), /No listings with a known price fit/);
});

test('mock plans sum exact cents and avoid inventing live or nearby event claims', async () => {
  const messages = [
    { role: 'system', content: `Weekly budget: $10.00 | Spent: $0.00 | Remaining: $10.00\n\nCatalog listings (2):\n- **One** | $0.10 | Venue | Sat\n- **Two** | $0.20 | Venue | Sun\n\nDetected query intent: planning` },
    { role: 'user', content: 'Plan my weekend' },
  ];
  const result = await generateAIResponse({ messages }, 'mock');
  assert.match(result.content, /Estimated catalog total: \$0\.30/);
  assert.doesNotMatch(result.content, /real events|near you|sync events/i);

  const noListingPlan = await generateAIResponse({ messages: [
    { role: 'system', content: 'Weekly budget: $10.00 | Spent: $0.00 | Remaining: $10.00\nDetected query intent: planning' },
    { role: 'user', content: 'Plan my weekend' },
  ] }, 'mock');
  assert.match(noListingPlan.content, /not catalog listings/);
  assert.doesNotMatch(noListingPlan.content, /real events|near you|sync events/i);
});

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

test('cloud provider selections stay local and never make a paid request', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('Unexpected outbound request');
  });
  const request = { messages: [{ role: 'user', content: 'Find weekend ideas' }] };
  for (const provider of ['openai', 'groq', 'claude', 'gemini']) {
    assert.equal((await generateAIResponse(request, provider)).provider, 'mock');
  }
  assert.equal(fetchMock.mock.callCount(), 0);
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
