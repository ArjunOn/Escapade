import { readSpendingRequest, type SpendingCategory, type SpendingRequest } from "./ai-planner-input.ts";
import { usdInputToMinor } from "./budget-display.ts";

/** Something the planner can do in the app. Each one is reversible except a journal entry, which stays until deleted. */
export type PlannerCommand =
  | { kind: "help" }
  | { kind: "open"; path: string; label: string }
  | { kind: "theme"; dark: boolean }
  | { kind: "budget"; amountMinor: string }
  | ({ kind: "spend" } & SpendingRequest)
  | { kind: "unspend"; match: string | null }
  | { kind: "activity"; title: string; daysAhead: number; startTime: string; durationMinutes: number; costMinor: string; category: SpendingCategory }
  | { kind: "goal"; title: string; targetValue: number; unit: string; longTerm: boolean }
  | { kind: "journal"; text: string; mood: "Happy" | "Neutral" | "Sad" | "Excited" | "Tired" }
  | { kind: "name"; name: string }
  | { kind: "city"; text: string }
  | { kind: "places"; query: string };

const PAGES: [RegExp, string, string][] = [
  [/^(?:dashboard|home)$/, "/", "Dashboard"], [/^discover$/, "/discover", "Discover"], [/^saved(?: events)?$/, "/saved", "Saved"],
  [/^(?:my week|week|planner|calendar|schedule)$/, "/planner", "My Week"], [/^goals?$/, "/goals", "Goals"], [/^budget$/, "/budget", "Budget"],
  [/^insights$/, "/insights", "Insights"], [/^journal$/, "/journal", "Journal"],
];
const AMOUNT = String.raw`\$? ?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d{1,7}(?:\.\d{1,2})?)\b(?! ?%)`;
const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const CATEGORY_WORDS: [SpendingCategory, RegExp][] = [
  ["Outdoor", /\b(?:hik(?:e|ing)|park|trail|bike|kayak|camping|walk)\b/i],
  ["Sports", /\b(?:gym|run|game|match|golf|tennis|swim|workout)\b/i],
  ["Events", /\b(?:concert|show|movie|museum|festival|theat(?:er|re)|event)\b/i],
  ["Social", /\b(?:dinner|lunch|brunch|coffee|drinks|party|friends|date)\b/i],
  ["Relaxation", /\b(?:spa|yoga|massage|read|nap|relax)\b/i],
  ["Traveling", /\b(?:trip|drive|flight|train|travel)\b/i],
];
const PLACE_WORDS = /\b(?:restaurants?|places? to eat|eat|food|dinner|lunch|brunch|breakfast|caf[eé]s?|coffee|baker(?:y|ies)|bars?|pubs?|brewer(?:y|ies)|sushi|pizza|tacos?|ramen|burgers?|bbq|steakhouses?|desserts?|ice cream|museums?|parks?|bowling|arcades?|spas?)\b/i;
const NOT_PLACES = /\b(?:events?|festivals?|concerts?|shows?(?! me\b)|plan|itinerary|schedule|budget|spend|spent|spending|expenses?|afford|weekend|free)\b/i;
const clean = (text: string) => text.replace(/^[\s:,-]+|[\s.,!?]+$/g, "").replace(/\s+/g, " ");
const capital = (text: string) => text ? text[0].toUpperCase() + text.slice(1) : text;

function readTime(text: string) {
  const match = /\b(?:at )?(\d{1,2})(?::(\d{2}))? ?(am|pm)\b|\bat (\d{1,2}):(\d{2})\b|\b(noon|midnight)\b/i.exec(text);
  if (!match) return null;
  let hour = Number(match[1] ?? match[4] ?? (match[6]?.toLowerCase() === "noon" ? 12 : 0));
  const minute = Number(match[2] ?? match[5] ?? 0);
  const half = match[3]?.toLowerCase();
  if (half) { if (hour < 1 || hour > 12) return null; hour = hour % 12 + (half === "pm" ? 12 : 0); }
  if (hour > 23 || minute > 59) return null;
  return { text: match[0], value: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}` };
}

function readDay(text: string, today: Date) {
  const match = /\b(?:on )?(?:this |next )?(today|tonight|tomorrow|sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i.exec(text);
  if (!match) return null;
  const word = match[1].toLowerCase();
  const daysAhead = word === "today" || word === "tonight" ? 0 : word === "tomorrow" ? 1
    : (DAYS.indexOf(word) - today.getDay() + 7) % 7 + (/\bnext\b/i.test(match[0]) ? 7 : 0);
  return { text: match[0], daysAhead };
}

/** Reads an instruction to change something in the app. Null means it is a question for the planner. */
export function readPlannerCommand(message: string, today = new Date()): PlannerCommand | null {
  const text = message.trim().replace(/\s+/g, " ");
  const lower = text.toLowerCase().replace(/[.!?]+$/, "");
  if (/^(?:help|what can you do|what can i (?:ask|say|do here))\b/.test(lower)) return { kind: "help" };

  const page = /^(?:please )?(?:open|go to|take me to|show me|navigate to|switch to) (?:the )?(?:my )?(.+?)(?: page| tab)?$/.exec(lower);
  const target = page && PAGES.find(([words]) => words.test(page[1]));
  if (target) return { kind: "open", path: target[1], label: target[2] };

  const theme = /\b(dark|light|night)(?: mode| theme)?\b/.exec(lower);
  if (theme && /\b(?:switch|turn|set|use|enable|change|go|make|disable)\b/.test(lower) && /\b(?:mode|theme)\b/.test(lower)) {
    return { kind: "theme", dark: (theme[1] !== "light") !== /\b(?:off|disable)\b/.test(lower) };
  }

  if (/\bbudget\b/.test(lower) && !/\b(?:plan|itinerary|schedule|events?|afford)\b/.test(lower)) {
    const budget = new RegExp(String.raw`^(?:please )?(?:(?:set|change|update|make|raise|lower|increase|decrease|reset|put)\b.*?\bbudget\b.*?(?:to|=|at|as)? ?${AMOUNT}|(?:my )?(?:weekly |week's )?budget (?:is|should be|to|=|of) ?${AMOUNT})`).exec(lower);
    const amountMinor = budget && usdInputToMinor((budget[1] ?? budget[2]).replace(/,/g, ""));
    if (amountMinor) return { kind: "budget", amountMinor };
  }

  const unspend = /^(?:please )?(?:remove|delete|undo|cancel|take off|erase)\b(?: my| the| that)?(?: last| latest| most recent)?(.*?)\b(?:expense|spending|purchase|charge|entry)\b/.exec(lower);
  if (unspend) return { kind: "unspend", match: clean(unspend[1].replace(/\b(?:for|on|of)\b/g, "")) || null };

  const name = /^(?:(?:please )?(?:change|set|update) my name to|call me|my name is) (.{2,50})$/i.exec(text);
  if (name) return { kind: "name", name: capital(clean(name[1])) };
  const city = /^(?:(?:please )?(?:change|set|update|move) my (?:city|location|home city|home) to|i (?:live|am based|'m based) in|i moved to) (.{2,100})$/i.exec(text);
  if (city) return { kind: "city", text: clean(city[1]) };

  const journal = /^(?:please )?(?:add|write|log|note|record|save|put)\b(?: a| an| this| in| to| into)*(?: my)? (?:journal|diary)(?: entry)?(?: that| saying| about)?:? (.+)$/i.exec(text)
    ?? /^(?:journal|diary|dear diary):? (.+)$/i.exec(text);
  if (journal) {
    const entry = clean(journal[1]);
    const mood = /\b(?:excited|thrilled|can't wait)\b/i.test(entry) ? "Excited" : /\b(?:happy|great|good|fun|loved|amazing)\b/i.test(entry) ? "Happy"
      : /\b(?:tired|exhausted|sleepy)\b/i.test(entry) ? "Tired" : /\b(?:sad|bad|upset|lonely|awful)\b/i.test(entry) ? "Sad" : "Neutral";
    return entry ? { kind: "journal", text: capital(entry), mood } : null;
  }

  const goal = /^(?:please )?(?:add|create|set|make|start)(?: me)?(?: a| an| new)*(?: (?:short|long)[- ]term)? goal(?: to| of| for|:)? (.+)$/i.exec(text);
  if (goal) {
    const title = capital(clean(goal[1]));
    const count = /\$ ?(\d{1,7})|\b(\d{1,7})\b(?: (\w+(?:-\w+)?))?/.exec(title);
    const dollars = Boolean(count?.[1]) || /\bsave\b|\bdollars?\b/i.test(title);
    const targetValue = Number(count?.[1] ?? count?.[2] ?? 1);
    if (!title || !(targetValue > 0)) return null;
    const unit = dollars ? "dollars" : count?.[3] && !/^(?:this|by|in|per|a|times?)$/i.test(count[3]) ? count[3].toLowerCase() : "times";
    return { kind: "goal", title, targetValue, unit: unit.slice(0, 40), longTerm: /\b(?:year|long[- ]term|annual)\b/i.test(text) };
  }

  const time = readTime(text);
  const day = readDay(text, today);
  const scheduling = /^(?:please )?(?:add|schedule|put|book|plan|block|reserve|set up)\b/i.test(text);
  if (scheduling && time && day) {
    const duration = /\bfor (\d{1,3}(?:\.\d)?) ?(hours?|hrs?|h|minutes?|mins?|m)\b/i.exec(text);
    const minutes = duration ? Math.round(Number(duration[1]) * (/^h/i.test(duration[2]) ? 60 : 1)) : 120;
    const cost = new RegExp(String.raw`(?:for|costs?|at)? ?\$ ?(\d{1,6}(?:\.\d{1,2})?)\b`, "i").exec(text);
    let title = text;
    for (const part of [time.text, day.text, duration?.[0], cost?.[0]]) if (part) title = title.replace(part, " ");
    title = clean(title.replace(/^(?:please )?(?:add|schedule|put|book|plan|block|reserve|set up)\b/i, "")
      .replace(/\b(?:to|on|in|into|for) (?:my )?(?:week|planner|calendar|schedule)\b/gi, "").replace(/\b(?:on|at|for)\s*$/i, ""));
    if (!title || minutes < 5 || minutes > 1440) return null;
    return { kind: "activity", title: capital(title), daysAhead: day.daysAhead, startTime: time.value, durationMinutes: minutes,
      costMinor: cost ? usdInputToMinor(cost[1]) ?? "0" : "0", category: CATEGORY_WORDS.find(([, words]) => words.test(title))?.[0] ?? "Other" };
  }

  if (PLACE_WORDS.test(text) && !NOT_PLACES.test(text) &&
      /^(?:please )?(?:find|show|get|suggest|recommend|search|look|where|what|which|any|best|good|top|is there|are there|i want|i'm looking)\b/i.test(text)) {
    const query = clean(text.replace(/^(?:please )?(?:(?:find|show|get|suggest|recommend|search|look(?:ing)?)(?: for)?(?: me| us)?|(?:where|what)(?: (?:can|should|could) (?:i|we)(?: (?:go for|go to|go|eat|get|have|grab|find))?|'s| is| are)?|which|is there|are there|i want|i'm looking for)\b/i, "")
      .replace(/\b(?:near me|nearby|around here|close by)\b/gi, "")).replace(/^(?:an?|some|any|the) /i, "").slice(0, 100);
    return { kind: "places", query: query.length < 2 ? "restaurants" : query };
  }

  const spending = readSpendingRequest(text);
  return spending ? { kind: "spend", ...spending } : null;
}
