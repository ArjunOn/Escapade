import assert from 'node:assert/strict';
import test from 'node:test';

test('a deployment without forecast activation makes no provider request', async (t) => {
  const original = process.env.NEXT_PUBLIC_ESCAPADE_WEATHER_ENABLED;
  delete process.env.NEXT_PUBLIC_ESCAPADE_WEATHER_ENABLED;
  try {
    const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected provider request'); });
    const { getWeatherForecast, plannerWeatherEnabled } = await import('../src/services/weather-service.ts');
    assert.equal(plannerWeatherEnabled, false);
    assert.deepEqual(await getWeatherForecast(42.3314, -83.0458, new AbortController().signal), []);
    assert.equal(fetch.mock.callCount(), 0);
  } finally {
    if (original !== undefined) process.env.NEXT_PUBLIC_ESCAPADE_WEATHER_ENABLED = original;
  }
});
