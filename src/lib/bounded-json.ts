export async function readBoundedText(body: ReadableStream<Uint8Array> | null, maxBytes: number) {
  if (!body) return { outcome: "invalid" } as const;
  const reader = body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        void reader.cancel().catch(() => undefined);
        return { outcome: "too_large" } as const;
      }
      text += decoder.decode(value, { stream: true });
    }
    return { outcome: "ready", text: text + decoder.decode() } as const;
  } catch {
    void reader.cancel().catch(() => undefined);
    return { outcome: "invalid" } as const;
  } finally {
    reader.releaseLock();
  }
}

export async function readBoundedJson(body: ReadableStream<Uint8Array> | null, maxBytes: number) {
  const result = await readBoundedText(body, maxBytes);
  if (result.outcome !== "ready") return result;
  try {
    return { outcome: "ready", body: JSON.parse(result.text) } as const;
  } catch {
    return { outcome: "invalid" } as const;
  }
}
