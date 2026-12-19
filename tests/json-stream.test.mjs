import assert from 'node:assert/strict';
import test from 'node:test';
import { jsonStream } from '../src/lib/json-stream.ts';

test('JSON stream matches JSON serialization across large arrays and supported values', async () => {
  const repeated = { label: 'shared value' };
  const selfReturning = { label: 'self-returning toJSON' };
  selfReturning.toJSON = function () { return this; };
  const keyed = { toJSON(key) { return { key, child: { toJSON() { return 'nested toJSON'; } } }; } };
  const value = {
    version: 1,
    date: new Date('2026-12-12T12:00:00.000Z'),
    omitted: undefined,
    entries: Array.from({ length: 1001 }, (_, index) => ({ index, title: `entry ${index}`, repeated })),
    selfReturning,
    keyed,
    arrayValues: [undefined, null, Number.NaN, Number.POSITIVE_INFINITY, -0],
  };
  const reader = jsonStream(value).getReader();
  let chunks = 0;
  const parts = [];
  while (true) {
    const result = await reader.read();
    if (result.done) break;
    chunks++;
    parts.push(result.value);
  }
  const decoded = await new Response(new Blob(parts)).json();
  assert.ok(chunks > 1, 'large JSON is emitted in multiple chunks');
  assert.deepEqual(decoded, JSON.parse(JSON.stringify(value)));
});

test('JSON stream reports values JSON cannot represent', async () => {
  const circular = {};
  circular.self = circular;
  await assert.rejects(() => new Response(jsonStream(circular)).text(), /circular structure/);
  await assert.rejects(() => new Response(jsonStream({ amount: 1n })).text(), /BigInt values/);
});

