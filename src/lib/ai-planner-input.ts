export const maxPlannerMessageLength = 2000;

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
