function* encodeJson(value: unknown, seen: WeakSet<object>, arrayItem = false, key = "", skipToJSON = false): Generator<string> {
  if (value === null || typeof value === "string" || typeof value === "boolean") {
    yield JSON.stringify(value);
    return;
  }
  if (typeof value === "number") {
    yield Number.isFinite(value) ? JSON.stringify(value) : "null";
    return;
  }
  if (typeof value === "bigint") throw new TypeError("BigInt values must be converted before JSON streaming");
  if (typeof value === "undefined" || typeof value === "function" || typeof value === "symbol") {
    if (arrayItem) yield "null";
    return;
  }
  if (typeof value !== "object") {
    yield "null";
    return;
  }

  if (seen.has(value)) throw new TypeError("Converting circular structure to JSON");
  seen.add(value);
  try {
    const toJSON = skipToJSON ? undefined : (value as { toJSON?: (key?: string) => unknown }).toJSON;
    if (typeof toJSON === "function") {
      const replacement = toJSON.call(value, key);
      if (replacement !== value) {
        yield* encodeJson(replacement, seen, arrayItem, key, true);
        return;
      }
    }
    if (Array.isArray(value)) {
      yield "[";
      for (let index = 0; index < value.length; index++) {
        if (index) yield ",";
        yield* encodeJson(value[index], seen, true, String(index));
      }
      yield "]";
      return;
    }

    yield "{";
    let first = true;
    for (const key of Object.keys(value)) {
      const item = (value as Record<string, unknown>)[key];
      if (typeof item === "undefined" || typeof item === "function" || typeof item === "symbol") continue;
      if (!first) yield ",";
      first = false;
      yield JSON.stringify(key);
      yield ":";
      yield* encodeJson(item, seen, false, key);
    }
    yield "}";
  } finally {
    seen.delete(value);
  }
}

export function jsonStream(value: unknown): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const chunks = encodeJson(value, new WeakSet());
  let complete = false;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (complete) {
        controller.close();
        return;
      }
      let text = "";
      try {
        while (text.length < 16_384) {
          const next = chunks.next();
          if (next.done) {
            complete = true;
            break;
          }
          text += next.value;
        }
        if (text) controller.enqueue(encoder.encode(text));
        if (complete) controller.close();
      } catch (error) {
        controller.error(error);
      }
    },
  });
}
