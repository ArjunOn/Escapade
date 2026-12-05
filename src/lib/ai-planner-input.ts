import { usdInputToMinor } from "./budget-display.ts";

export const maxPlannerMessageLength = 2000;
export const maxPlannerRequestBytes = 256 * 1024;

export async function readPlannerRequest(body: Request["body"]) {
  if (!body) return { outcome: "invalid" } as const;
  const reader = body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let json = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxPlannerRequestBytes) {
        void reader.cancel().catch(() => undefined);
        return { outcome: "too_large" } as const;
      }
      json += decoder.decode(value, { stream: true });
    }
    return { outcome: "ready", body: JSON.parse(json + decoder.decode()) } as const;
  } catch {
    void reader.cancel().catch(() => undefined);
    return { outcome: "invalid" } as const;
  } finally {
    reader.releaseLock();
  }
}


type PlannerMessage = { role: "user" | "assistant"; content: string };

function stringList(input: unknown): string[] | null {
  if (input === undefined) return [];
  if (!Array.isArray(input) || input.length > 30 ||
      input.some(item => typeof item !== "string" || item.length > 80)) return null;
  return input;
}

export function parsePlannerConversation(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const body = input as Record<string, unknown>;
  if (typeof body.message !== "string" || body.message.length > maxPlannerMessageLength || !body.message.trim()) return null;
  const preferences = stringList(body.preferences);
  const vibes = stringList(body.vibes);
  if (!preferences || !vibes) return null;
  const history = body.conversationHistory ?? [];
  if (!Array.isArray(history) || history.length > 6) return null;
  const conversationHistory: PlannerMessage[] = [];
  for (const entry of history) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
    const { role, content } = entry as Record<string, unknown>;
    if ((role !== "user" && role !== "assistant") || typeof content !== "string" || !content.trim() ||
        content.length > (role === "user" ? maxPlannerMessageLength : 8000)) return null;
    conversationHistory.push({ role, content });
  }
  return { message: body.message.trim(), preferences, vibes, conversationHistory };
}

export function requestedUsdCap(message: string): string | null {
  let cap: bigint | null = null;
  for (const match of message.matchAll(/\b(with|under|less than|at most|up to|budget of)\s+\$([0-9]{1,9}(?:\.[0-9]{1,2})?)(?!\w|[.,]\d)/gi)) {
    const amount = usdInputToMinor(match[2]);
    if (amount === null) continue;
    const minor = BigInt(amount);
    const strict = /^(under|less than)$/i.test(match[1]);
    const maximum = strict && minor > BigInt(0) ? minor - BigInt(1) : minor;
    if (cap === null || maximum < cap) cap = maximum;
  }
  return cap?.toString() ?? null;
}
