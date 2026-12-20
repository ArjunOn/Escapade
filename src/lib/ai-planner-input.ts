import { usdInputToMinor } from "./budget-display.ts";
import { readBoundedJson } from "./bounded-json.ts";

export const maxPlannerMessageLength = 2000;
/** A question typed in another search box, handed to the planner for this browser tab only. */
export const PLANNER_PROMPT_KEY = "escapade-planner-prompt";
export const maxPlannerRequestBytes = 256 * 1024;

export function readPlannerRequest(body: Request["body"]) {
  return readBoundedJson(body, maxPlannerRequestBytes);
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

export type SpendingCategory = "Traveling" | "Events" | "Social" | "Sports" | "Outdoor" | "Relaxation" | "Other";
export type SpendingRequest = { amountMinor: string; description: string; category: SpendingCategory; daysAgo: 0 | 1 };

const SPENDING_CATEGORIES: [SpendingCategory, RegExp][] = [
  ["Traveling", /\b(?:fuel|gas|petrol|uber|lyft|taxi|cab|parking|tolls?|train|bus|flights?|airfare|hotel|transit|metro)\b/i],
  ["Events", /\b(?:tickets?|concerts?|shows?|movies?|cinema|museum|festival|admission)\b/i],
  ["Social", /\b(?:dinner|lunch|breakfast|brunch|coffee|drinks?|bar|food|restaurant|pizza|beer|wine|snacks?)\b/i],
  ["Sports", /\b(?:gym|fitness|golf|bowling|climbing|game)\b/i],
  ["Outdoor", /\b(?:park|hik(?:e|ing)|camping|kayak|bike)\b/i],
  ["Relaxation", /\b(?:spa|massage|yoga)\b/i],
];

/** Reads "add $13 for fuel", "I spent 20 dollars on lunch yesterday" and similar. Null when it is not a spending request. */
export function readSpendingRequest(message: string): SpendingRequest | null {
  const text = message.trim().replace(/\s+/g, " ");
  if (!/\b(?:add|log|record|track|spent|spend|paid|pay)\b/i.test(text) || /\b(?:plan|itinerary|schedule)\b/i.test(text)) return null;
  const number = String.raw`(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d{1,6}(?:\.\d{1,2})?)`;
  const amount = new RegExp(String.raw`\$ ?${number}(?![\d.,])|\b${number} ?(?:\$|dollars?|bucks|usd\b)`, "i").exec(text);
  const amountMinor = amount && usdInputToMinor((amount[1] ?? amount[2]).replace(/,/g, ""));
  if (!amount || !amountMinor || amountMinor === "0") return null;
  const after = text.slice(amount.index + amount[0].length);
  const before = text.slice(0, amount.index).replace(/^.*?\b(?:add|log|record|track|spent|spend|paid|pay)\b/i, "");
  const daysAgo = /\byesterday\b/i.test(text) ? 1 : 0;
  const description = (/\b(?:for|on)\b (.+)/i.exec(after)?.[1] ?? (after.trim() || before))
    .replace(/\b(?:as|to|in|into|from|under)\b (?:an? |my |the )?(?:spending|expenses?|budget)\b.*$/i, "")
    .replace(/\b(?:spending|expenses?|today|yesterday)\b/gi, "")
    .replace(/[\s.,!?]+$|^[\s,]+/g, "").replace(/\s+/g, " ").slice(0, 80);
  const category = SPENDING_CATEGORIES.find(([, words]) => words.test(description))?.[0] ?? "Other";
  return { amountMinor, description: description ? description[0].toUpperCase() + description.slice(1) : "Spending", category, daysAgo };
}
